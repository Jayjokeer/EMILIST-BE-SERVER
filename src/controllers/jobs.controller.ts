import { StatusCodes } from "http-status-codes";
import { catchAsync } from "../errors/error-handler";
import { successResponse } from "../helpers/success-response";
import { NextFunction, Request, Response } from "express";
import * as jobService from "../services/job.service";
import { IJob, IMilestone, IRecurringJob, IUpdateJob } from "../interfaces/jobs.interface";
import { JwtPayload } from "jsonwebtoken";
import { BadRequestError, ForbiddenError, NotFoundError, UnauthorizedError } from "../errors/error";
import { IProject } from "../interfaces/project.interface";
import * as projectService from "../services/project.service";
import { CounterOfferRoleEnum, CounterOfferStatusEnum, ProjectStatusEnum } from "../enums/project.enum";
import { JobStatusEnum, JobType, MilestoneEnum, MilestonePaymentStatus, QuoteStatusEnum, JobUrgencyEnum } from "../enums/jobs.enum";
import * as authService from "../services/auth.service";
import { sendEmail } from "../utils/send_email";
import { acceptDirectJobApplicationMessage, acceptJobApplicationMessage, contractClosedReviewOwnerMessage, counterOfferMessage, directJobApplicationMessage, postQuoteMessage, requestForQuoteMessage, sendJobApplicationMessage } from "../utils/templates";
import mongoose from "mongoose";
import Project from "../models/project.model";
import * as  businessService from "../services/business.service";
import * as notificationService from "../services/notification.service";
import { NotificationTypeEnum } from "../enums/notification.enum";
import * as userService from "../services/auth.service";
import * as reviewService from "../services/review.service";
import * as subscriptionService from "../services/subscription.service";
import * as planService from "../services/plan.service";
import { PlanEnum } from "../enums/plan.enum";
import { calculateNextMaintenanceDate } from "../utils/utility";
import { JobAttentionType } from "../enums/job-attention.enum";
import * as jobAttentionService from "../services/job-attention.service";
import { getUserRoom } from "../socket";
import { io } from "../server";
import * as invoicePaymentReminderService from "../services/invoice-payment-reminder.service";
import { config } from "../utils/config";
import { buildFrontendUrl } from "../utils/frontend-url";

// ===================== HELPER: Map new fields to old for backward compat =====================
function mapJobBodyToLegacy(body: any): any {
  const mapped = { ...body };

  // Map jobCategory -> category
  if (mapped.jobCategory && !mapped.category) {
    mapped.category = mapped.jobCategory;
  }

  // Map location object -> legacy location string (for old code paths)
  if (mapped.location && typeof mapped.location === 'object' && mapped.location.address && !mapped.location) {
    // Keep as object; the model handles the mixed type
  }

  // Map experienceLevel -> expertLevel
  if (mapped.experienceLevel && !mapped.expertLevel) {
    const reverseLevelMap: Record<string, string> = {
      apprentice: 'one',
      junior: 'two',
      intermediate: 'three',
      senior: 'four',
    };
    mapped.expertLevel = reverseLevelMap[mapped.experienceLevel] || mapped.experienceLevel;
  }

  // Map urgency-based budget fields -> legacy budget
  if (!mapped.budget) {
    if (mapped.totalBudget?.amount) {
      mapped.budget = mapped.totalBudget.amount;
    } else if (mapped.estimatedBudget?.amount) {
      mapped.budget = mapped.estimatedBudget.amount;
    } else if (mapped.recurringBudget?.amount) {
      mapped.budget = mapped.recurringBudget.amount;
    }
  }

  // Map urgency-based duration -> legacy duration
  if (!mapped.duration && mapped.jobDuration) {
    mapped.duration = {
      number: mapped.jobDuration.value,
      period: mapped.jobDuration.unit === 'hours' ? 'days' : mapped.jobDuration.unit,
    };
  }

  // Map jobSchedule.startDate -> startDate
  if (mapped.jobSchedule?.startDate && !mapped.startDate) {
    mapped.startDate = mapped.jobSchedule.startDate;
  }

  // Set type based on allowBidding
  if (mapped.allowBidding !== undefined && !mapped.type) {
    mapped.type = mapped.allowBidding ? JobType.biddable : JobType.regular;
  }

  // If expertId is set, force type to direct
  if (mapped.expertId) {
    mapped.type = JobType.direct;
  }

  return mapped;
}

const emitJobAttention = (recipientId: string, event: any) => {
  if (!io) return;
  io.to(getUserRoom(recipientId)).emit('job:attention:new', {
    eventId: String(event._id),
    jobId: String(event.jobId),
    applicationId: event.applicationId ? String(event.applicationId) : undefined,
    type: event.type,
    createdAt: event.createdAt,
  });
};

/**
 * Sanitize body to strip fields not matching the jobUrgency
 */
function sanitizeByUrgency(body: any): void {
  if (!body.jobUrgency) return;

  if (body.jobUrgency === JobUrgencyEnum.right_now) {
    delete body.jobFrequency;
    delete body.recurringBudget;
    delete body.jobSchedule;
    delete body.estimatedBudget;
    delete body.startDate;
    delete body.endDate;
  } else if (body.jobUrgency === JobUrgencyEnum.in_future) {
    delete body.jobFrequency;
    delete body.recurringBudget;
    delete body.jobDuration;
    delete body.totalBudget;
  } else if (body.jobUrgency === JobUrgencyEnum.regularly) {
    delete body.jobSchedule;
    delete body.estimatedBudget;
    delete body.jobDuration;
    delete body.totalBudget;
  }
}

// ===================== CREATE JOB =====================
export const createJobController = catchAsync( async (req: JwtPayload, res: Response) => {
    const job: IJob = req.body;
    const {artisan} = req.body;
    const files = req.files as Express.Multer.File[];

    const mappedBody = mapJobBodyToLegacy(job);

    sanitizeByUrgency(mappedBody);

    if (files && files.length > 0) {
      const fileObjects = files.map((file) => ({
        id: new mongoose.Types.ObjectId(),
        url: file.path, 
      }));
      mappedBody.jobFiles = fileObjects;
    }

    if (mappedBody.expertId) {
      const business = await businessService.findBusinessByUniqueId(mappedBody.expertId);
      if (!business) throw new NotFoundError("Business (expert) not found for the provided expert ID!");
      
      const userId = req.user.id;
      mappedBody.userId = userId;
      mappedBody.type = JobType.direct;
      mappedBody.allowBidding = false;
      mappedBody.isDirectHire = true;
 
      const data = await jobService.createJob(mappedBody);

      const artisanUser = await authService.findUserById(String(business.userId));
      if (!artisanUser) throw new NotFoundError("User associated with this business not found!");

      const payload: any = {
        job: data._id,
        user: artisanUser._id,
        creator: userId,
        businessId: business._id,
        directJobStatus: ProjectStatusEnum.pending,
      };
      const project = await projectService.createProject(payload);
      data.applications = [];
      data.applications!.push(String(project._id));
      await data.save();
      const { html, subject } = directJobApplicationMessage(
        jobEmailDisplayName(artisanUser, "there"),
        jobEmailDisplayName(req.user, "An Emilist customer"),
        String(data._id),
      );
      await sendEmail(artisanUser.email, subject, html); 
      return successResponse(res, StatusCodes.CREATED, data);
    }

    // Handle direct job via artisan field (legacy path)
    if (mappedBody.type == JobType.direct && artisan && !mappedBody.expertId) {
      const user = await authService.findUserByEmailOrUserNameDirectJob(artisan);
      if(!user) throw new NotFoundError("User not found!");
      
      const userId = req.user.id;
      mappedBody.userId = userId;

      const data = await jobService.createJob(mappedBody);

      const payload: any = {
        job: data._id,
        user: user._id,
        creator: userId,
        directJobStatus: ProjectStatusEnum.pending,
      };
      const project = await projectService.createProject(payload);
      data.applications = [];
      data.applications!.push(String(project._id));
      await data.save();
      const { html, subject } = directJobApplicationMessage(
        jobEmailDisplayName(user, "there"),
        jobEmailDisplayName(req.user, "An Emilist customer"),
        String(data._id),
      );
      await sendEmail(user.email, subject, html); 
      return successResponse(res, StatusCodes.CREATED, data);
    }

    // Standard job creation
    const user = req.user._id;
    mappedBody.userId = user;
    const data = await jobService.createJob(mappedBody);

    successResponse(res, StatusCodes.CREATED, data);
});

export const allUserJobController = catchAsync(async (req: JwtPayload, res: Response) => {
  const { page = 1, limit = 10, search = null, title, location, category, service } = req.query;
  const filters = {
    title, 
    location, 
    category, 
    service
  };  
  const data = await jobService.fetchAllUserJobs(
    req.user.id,
    Number(page),
    Number(limit),
    search as string,
    filters,
  );

  successResponse(res, StatusCodes.OK, data);
});

// Accepts either a repeated query param (?categories=A&categories=B) or a
// comma-separated single value (?categories=A,B).
function parseListParam(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const list = Array.isArray(value) ? value : String(value).split(',');
  const cleaned = list.map((v) => String(v).trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : undefined;
}

const jobEmailDisplayName = (user: any, fallback: string) => {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
  return fullName || user?.fullName || user?.userName || user?.email?.split("@")[0] || fallback;
};

export const allJobsController = catchAsync(async (req: JwtPayload, res: Response) => {
    const { page = 1, limit = 10, title, location, category, service } = req.query;

    const userId = req.user?.id ?? req.user?._id ?? null;
    const search = req.query.search as string || null;
    const filters = {
      title,
      location,
      category,
      service,
      categories: parseListParam(req.query.categories ?? req.query.jobCategory),
      locations: parseListParam(req.query.locations),
      minBudget: req.query.minBudget !== undefined ? Number(req.query.minBudget) : undefined,
      maxBudget: req.query.maxBudget !== undefined ? Number(req.query.maxBudget) : undefined,
      jobUrgency: req.query.jobUrgency as string | undefined,
      experienceLevel: parseListParam(req.query.experienceLevel),
      minRating: req.query.minRating !== undefined ? Number(req.query.minRating) : undefined,
    };
    const data = await jobService.fetchAllJobs(Number(page), Number(limit), userId, search, filters );
    successResponse(res, StatusCodes.OK, data);
  });

export const fetchSingleJobController = catchAsync( async (req: JwtPayload, res: Response) => {
    const { id, reviewsPage = 1, reviewsLimit = 5 } = req.query;
    if(!id){
        throw new NotFoundError("Id required!");
    };
    const data = await jobService.fetchJobByIdWithDetails(
      String(id),
      Number(reviewsPage),
      Number(reviewsLimit),
      String(req.user?.id ?? req.user?._id ?? '') || undefined,
    );



    successResponse(res,StatusCodes.OK, data);
});

export const likeJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id;
  const { jobId } = req.params;

    
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
        throw new NotFoundError("Job not found!");
    }


    const existingLike = await jobService.ifLikedJob(jobId, userId);
    if(existingLike) {
        throw new BadRequestError("Job previously liked!");
    }

    
    const data = await jobService.createJobLike({job: jobId, user: userId});
 

    successResponse(res,StatusCodes.CREATED, data);
});

export const fetchLikedJobsController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const { page = 1, limit = 10 } = req.query;
  
    const data = await jobService.fetchLikedJobs(userId, Number(page), Number(limit));
    successResponse(res, StatusCodes.OK, data);
  });

  export const unlikeJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const {jobId} = req.params;
     const data = await jobService.unlikeJob(jobId, userId);
    successResponse(res, StatusCodes.OK, data);
  });
  
  export const applyForJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id;
    const { jobId, type, maximumPrice, milestones , businessId} = req.body;
  
   
    const job = await jobService.fetchJobById(String(jobId));
    if (!job) {
      throw new NotFoundError("Job not found!");
    }
    if (String(userId) === String(job.userId)) {
      throw new BadRequestError("You cannot apply to your own job!");
    }
    if(job.status !== JobStatusEnum.listed && job.status !== JobStatusEnum.pending && job.status !== JobStatusEnum.in_review){
      throw new BadRequestError("You can only apply to a listed job!")
    }

    const existingApplication = await projectService.fetchApplicationByJobAndUser(String(jobId), String(userId));
    if (existingApplication) {
      throw new BadRequestError("You have already applied to this job!");
    }
    const business = await businessService.fetchSingleBusiness(String(businessId));
    if(!business){
      throw new NotFoundError("Business not found!");
    }
    if (String((business.userId as any)?._id || business.userId) !== String(userId)) {
      throw new UnauthorizedError("You can only apply with a business that belongs to you!");
    }
    const payload: any = {
      job: jobId,
      user: userId,
      creator: job.userId,
      businessId: businessId,
    };
  
    
    if (type === JobType.biddable) {
      if (!maximumPrice || !milestones) {
        throw new BadRequestError("Both maximumPrice and milestones are required for biddable jobs.");
      }
  
      payload.biddableDetails = {
        maximumPrice,
        milestones: milestones.map((milestone: any) => ({
          milestoneId: milestone.milestoneId,
          amount: milestone.amount,
          achievement: milestone.achievement,
        })),
      };
      payload.initialBiddableDetails = payload.biddableDetails;
    }
  
   
    const projectData = await projectService.createProject({ ...payload, status: ProjectStatusEnum.applied });
  
    
    job.applications!.push(String(projectData._id));
    await job.save();

    const attentionEvent = await jobAttentionService.createAttentionEvent({
      jobId: String(job._id),
      applicationId: String(projectData._id),
      recipientId: String(job.userId),
      actorId: String(userId),
      type: JobAttentionType.NEW_APPLICATION,
      sourceId: String(projectData._id),
    });
    emitJobAttention(String(job.userId), attentionEvent);
  
    const applicantName = jobEmailDisplayName(req.user, "An Emilist professional");
    const notificationPayload = {
      userId: job.userId,
      title: "Job Application",
      message: `${applicantName} applied to your job titled: ${job.title || "your job"}`,
      type: NotificationTypeEnum.job,
      resourceId: String(job._id),
      action: "application_received",
      metadata: {
        jobId: String(job._id),
        applicationId: String(projectData._id),
        applicantId: String(userId),
      },
    }
    const user = await userService.findUserById(job.userId);
    if (!user) throw new NotFoundError("Job owner not found!");
    const recipientName = jobEmailDisplayName(user, "there");
    const {html, subject} = sendJobApplicationMessage(recipientName, applicantName, job.title || "your job");
    try {
      await sendEmail(user.email, subject, html);
    } catch (error) {
      console.error(`Failed to send job application email for job ${job._id}:`, error);
    }
    await notificationService.createNotification(notificationPayload);
    successResponse(res, StatusCodes.CREATED, projectData);
  });
  
  
  export const deleteJobApplicationController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const {projectId} = req.params;
    const project = await projectService.fetchProjectById(projectId);

    if(!project){
      throw new NotFoundError("Application not found!");
    }
    if(project.status !== ProjectStatusEnum.applied && project.status !== ProjectStatusEnum.in_review && (project.status as any) !== "pending"){
      throw new BadRequestError("You can only withdraw an applied application!");
    }
    const _withdrawJobId = String(project.job);
    await jobService.deleteJobApplication(project.job, projectId);
    await projectService.deleteProject(projectId, userId);
    try {
      const _wJob = await jobService.fetchJobById(_withdrawJobId);
      if (_wJob) {
        const ProjectModelW = Project;
        const _remainingW = await ProjectModelW.countDocuments({ job: _wJob._id, status: { $nin: [ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
        if (_remainingW === 0 && (String(_wJob.status) === String(JobStatusEnum.in_review) || String(_wJob.status) === "pending")) {
          _wJob.status = JobStatusEnum.listed;
          await _wJob.save();
        }
      }
    } catch (e) {}
    successResponse(res, StatusCodes.OK, "Application withdrawn");
  });
  export const deleteJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const {jobId} = req.params;
    const job = await jobService.fetchJobById(jobId);
    if(!job) throw new NotFoundError("Job not found!");
    if(String(job.userId) !== String(userId)) throw new UnauthorizedError("Unauthorized!");
    if(job.acceptedApplicationId){
      throw new BadRequestError("You can only delete a job with no accepted applicant!");
    }
    await jobService.deleteJobById(jobId, userId);
    successResponse(res, StatusCodes.OK, "Job deleted successfully");
  });

  export const cancelJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = String(req.user.id ?? req.user._id);
    const { jobId } = req.params;
    const { reason } = req.body;
    const job: any = await jobService.fetchJobById(jobId);

    if (!job) throw new NotFoundError("Job not found!");
    if (String(job.userId) !== userId) {
      throw new ForbiddenError("Only the job owner can cancel this job");
    }

    const blockReason = jobService.jobCancellationBlockReason(job);
    if (blockReason) throw new BadRequestError(blockReason);
    if (await jobService.hasBlockingJobTransaction(jobId)) {
      throw new BadRequestError(
        "A payment for this job is pending, processing, or completed; contact support before cancelling",
      );
    }

    const previousStatus = job.status;
    const acceptedProject: any = job.acceptedApplicationId
      ? await projectService.fetchProjectById(String(job.acceptedApplicationId))
      : null;

    job.status = JobStatusEnum.cancelled;
    job.isListed = false;
    job.cancellation = {
      reason,
      previousStatus,
      cancelledBy: userId,
      cancelledAt: new Date(),
    };
    await job.save();

    if (job.isRecurring || job.recurringJobId) {
      await jobService.deactivateRecurringJobBySourceJob(jobId);
    }

    await Project.updateMany(
      { job: job._id, status: { $nin: [ProjectStatusEnum.completed, ProjectStatusEnum.cancelled] } },
      { $set: { status: ProjectStatusEnum.cancelled } },
    );

    if (acceptedProject?.user) {
      try {
        await notificationService.createNotification({
          userId: acceptedProject.user,
          title: "Job cancelled",
          message: `${job.title || "A job"} was cancelled by the job owner. Reason: ${reason}`,
          type: NotificationTypeEnum.job,
          resourceId: String(job._id),
          action: "job_cancelled",
          metadata: { jobId: String(job._id), reason },
        });
      } catch (error) {
        console.error(`Could not create cancellation notification for job ${job._id}:`, error);
      }
    }

    const data = await jobService.fetchJobByIdWithDetails(jobId, 1, 5, userId);
    return successResponse(res, StatusCodes.OK, data);
  });

  export const fetchJobApplicantsController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id;
    const { jobId, status } = req.query;
    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 10;

    const data = await jobService.fetchJobApplicants(
      String(userId),
      jobId ? String(jobId) : undefined,
      status ? String(status) : undefined,
      page,
      limit
    );
    return successResponse(res, StatusCodes.OK, data);
  });

  export const fetchApplicationByIdController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = String(req.user.id);
    const { applicationId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(applicationId)) {
      throw new BadRequestError('Invalid application ID!');
    }

    const application: any = await projectService.fetchApplicationByIdWithDetails(applicationId);
    if (!application) throw new NotFoundError('Application not found!');

    const applicantId = String(application.user?._id || application.user);
    const jobOwnerId = String(application.creator?._id || application.creator);
    if (userId !== applicantId && userId !== jobOwnerId) {
      throw new UnauthorizedError('Only the job owner or applicant can view this application!');
    }

    const offers = Array.isArray(application.counterOffers) ? application.counterOffers : [];
    const initialBid = application.initialBiddableDetails || null;
    const currentBid = application.biddableDetails || null;
    const bidHistory = [
      ...(initialBid ? [{
        type: 'INITIAL_BID',
        madeBy: application.user,
        madeByRole: CounterOfferRoleEnum.applicant,
        maximumPrice: initialBid.maximumPrice,
        milestones: initialBid.milestones || [],
        message: null,
        status: offers.length ? 'countered' : 'submitted',
        createdAt: application.appliedAt || application.createdAt,
        respondedAt: null,
      }] : []),
      ...offers.map((offer: any) => ({
        _id: offer._id,
        type: 'COUNTER_OFFER',
        madeBy: offer.madeBy,
        madeByRole: offer.madeByRole,
        maximumPrice: offer.maximumPrice,
        milestones: offer.milestones || [],
        message: offer.message || null,
        status: offer.status,
        createdAt: offer.createdAt,
        respondedAt: offer.respondedAt || null,
      })),
    ];
    const attentionMap = await jobAttentionService.getApplicationAttentionSummaries(userId, [applicationId]);

    return successResponse(res, StatusCodes.OK, {
      ...application,
      participantRole: userId === jobOwnerId ? CounterOfferRoleEnum.job_owner : CounterOfferRoleEnum.applicant,
      initialBid,
      currentBid,
      bidHistory,
      latestCounterOffer: offers.length ? offers[offers.length - 1] : null,
      counterOfferSummary: counterOfferSummary(application),
      attention: attentionMap.get(applicationId) || jobAttentionService.emptyAttentionSummary(),
    });
  });

  const counterOfferSummary = (project: any) => {
    const offers = project.counterOffers || [];
    const jobOwnerUsed = offers.filter((offer: any) => offer.madeByRole === CounterOfferRoleEnum.job_owner).length;
    const applicantUsed = offers.filter((offer: any) => offer.madeByRole === CounterOfferRoleEnum.applicant).length;
    return {
      maxPerParty: 2,
      jobOwnerUsed,
      applicantUsed,
      jobOwnerRemaining: Math.max(0, 2 - jobOwnerUsed),
      applicantRemaining: Math.max(0, 2 - applicantUsed),
    };
  };

  export const counterBidController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = String(req.user.id);
    const { projectId } = req.params;
    const { maximumPrice, milestones, message } = req.body;
    const project: any = await projectService.fetchProjectById(projectId);

    if (!project) throw new NotFoundError("Application not found!");
    const isOwner = String(project.creator) === userId;
    const isApplicant = String(project.user) === userId;
    if (!isOwner && !isApplicant) throw new UnauthorizedError("Only the job owner or applicant can counter this bid!");

    const job: any = await jobService.fetchJobById(String(project.job));
    if (!job) throw new NotFoundError("Job not found!");
    if (job.type !== JobType.biddable) throw new BadRequestError("Counteroffers are only allowed for biddable jobs!");
    if (job.acceptedApplicationId || ![ProjectStatusEnum.applied, ProjectStatusEnum.in_review, ProjectStatusEnum.pending].includes(project.status)) {
      throw new BadRequestError("This application is no longer open for negotiation!");
    }

    const role = isOwner ? CounterOfferRoleEnum.job_owner : CounterOfferRoleEnum.applicant;
    const offers: any[] = project.counterOffers || [];
    const latest = offers[offers.length - 1];
    const used = offers.filter((offer: any) => offer.madeByRole === role).length;
    if (used >= 2) throw new BadRequestError(`The ${isOwner ? 'job owner' : 'applicant'} has already used both counteroffers!`);
    if (!latest && isApplicant) throw new BadRequestError("The applicant's original bid is already the current offer. Wait for the job owner to counter it!");
    if (latest?.status === CounterOfferStatusEnum.accepted) throw new BadRequestError("This negotiation has already been accepted!");
    if (latest?.status === CounterOfferStatusEnum.pending && latest.madeByRole === role) {
      throw new BadRequestError("You cannot make two counteroffers in a row. Wait for the other party to respond!");
    }
    if (latest?.status === CounterOfferStatusEnum.rejected && latest.madeByRole !== role) {
      throw new BadRequestError("Only the party whose counteroffer was rejected can submit the next counteroffer!");
    }

    const milestoneIds = milestones.map((milestone: any) => String(milestone.milestoneId));
    const validMilestoneIds = new Set((job.milestones || []).map((milestone: any) => String(milestone._id)));
    if (new Set(milestoneIds).size !== milestoneIds.length || milestoneIds.some((id: string) => !validMilestoneIds.has(id))) {
      throw new BadRequestError("Each milestoneId must be unique and belong to this job!");
    }
    if (milestoneIds.length !== validMilestoneIds.size) {
      throw new BadRequestError("The counteroffer must include every job milestone!");
    }
    const milestoneTotal = milestones.reduce((sum: number, milestone: any) => sum + Number(milestone.amount), 0);
    if (Math.abs(milestoneTotal - Number(maximumPrice)) > 0.01) {
      throw new BadRequestError("maximumPrice must equal the total of all milestone amounts!");
    }

    if (!project.initialBiddableDetails) project.initialBiddableDetails = project.biddableDetails;
    if (latest?.status === CounterOfferStatusEnum.pending) {
      latest.status = CounterOfferStatusEnum.countered;
      latest.respondedAt = new Date();
    }
    const normalizedMilestones = milestones.map((milestone: any) => ({
      milestoneId: milestone.milestoneId,
      amount: milestone.amount,
      achievement: milestone.achievement,
    }));
    project.counterOffers.push({
      madeBy: userId,
      madeByRole: role,
      maximumPrice,
      milestones: normalizedMilestones,
      message,
      status: CounterOfferStatusEnum.pending,
    });
    project.biddableDetails = { maximumPrice, milestones: normalizedMilestones };
    await project.save();

    if (isOwner) {
      await jobAttentionService.resolveApplicationAttention({
        recipientId: userId,
        applicationId: String(project._id),
        type: JobAttentionType.NEW_APPLICATION,
      });
    }

    const recipientId = isOwner ? String(project.user) : String(project.creator);
    if (isOwner) {
      const createdCounterOffer = project.counterOffers[project.counterOffers.length - 1];
      const attentionEvent = await jobAttentionService.createAttentionEvent({
        jobId: String(job._id),
        applicationId: String(project._id),
        recipientId,
        actorId: userId,
        type: JobAttentionType.COUNTER_OFFER,
        sourceId: String(createdCounterOffer._id),
      });
      emitJobAttention(recipientId, attentionEvent);
    }
    await notificationService.createNotification({
      userId: recipientId,
      title: "New counteroffer",
      message: `${jobEmailDisplayName(req.user, "An Emilist user")} sent a counteroffer for ${job.title || "your job"}`,
      type: NotificationTypeEnum.job,
      resourceId: String(job._id),
      action: "counteroffer_received",
      metadata: {
        jobId: String(job._id),
        applicationId: String(project._id),
      },
    });
    const recipient = await userService.findUserById(recipientId);
    if (recipient?.email) {
      const recipientName = recipient.userName || recipient.firstName || 'there';
      const senderName = req.user.userName || req.user.firstName || 'A user';
      const { html, subject } = counterOfferMessage(
        recipientName,
        senderName,
        job.title,
        Number(maximumPrice),
        job.currency,
      );
      try {
        await sendEmail(recipient.email, subject, html);
      } catch (error) {
        console.error(`Failed to send counteroffer email for application ${projectId}:`, error);
      }
    }

    return successResponse(res, StatusCodes.OK, {
      application: project,
      counterOfferSummary: counterOfferSummary(project),
    });
  });

  export const respondToCounterBidController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = String(req.user.id);
    const { projectId } = req.params;
    const { action } = req.body;
    const project: any = await projectService.fetchProjectById(projectId);

    if (!project) throw new NotFoundError("Application not found!");
    const isOwner = String(project.creator) === userId;
    const isApplicant = String(project.user) === userId;
    if (!isOwner && !isApplicant) throw new UnauthorizedError("Only the job owner or applicant can respond to this counteroffer!");

    const job: any = await jobService.fetchJobById(String(project.job));
    if (!job) throw new NotFoundError("Job not found!");
    if (job.type !== JobType.biddable) throw new BadRequestError("Counteroffers are only allowed for biddable jobs!");
    if (![ProjectStatusEnum.applied, ProjectStatusEnum.in_review, ProjectStatusEnum.pending].includes(project.status)) {
      throw new BadRequestError("This application is no longer open for negotiation!");
    }
    const offers: any[] = project.counterOffers || [];
    const latest = offers[offers.length - 1];
    if (!latest || latest.status !== CounterOfferStatusEnum.pending) throw new BadRequestError("There is no pending counteroffer to respond to!");
    if (String(latest.madeBy) === userId) throw new BadRequestError("You cannot respond to your own counteroffer!");
    if (job.acceptedApplicationId) throw new BadRequestError("This job already has an accepted applicant!");

    latest.respondedAt = new Date();
    if (action === 'reject') {
      latest.status = CounterOfferStatusEnum.rejected;
      const previousOffer = offers.length > 1 ? offers[offers.length - 2] : project.initialBiddableDetails;
      if (previousOffer) {
        project.biddableDetails = {
          maximumPrice: previousOffer.maximumPrice,
          milestones: previousOffer.milestones,
        };
      }
      await project.save();
    } else {
      latest.status = CounterOfferStatusEnum.accepted;
      jobService.activateAcceptedApplication(job, project);
      job.maximumPrice = project.biddableDetails.maximumPrice;
      (project.biddableDetails.milestones || []).forEach((offeredMilestone: any) => {
        const milestone = (job.milestones || []).find((item: any) => String(item._id) === String(offeredMilestone.milestoneId));
        if (milestone) {
          milestone.amount = offeredMilestone.amount;
          milestone.achievement = offeredMilestone.achievement;
        }
      });
      await projectService.updateRejectProject(projectId, String(job._id));
      await project.save();
      await job.save();
    }

    if (isOwner) {
      await jobAttentionService.resolveApplicationAttention({
        recipientId: userId,
        applicationId: String(project._id),
        type: JobAttentionType.NEW_APPLICATION,
      });
    }

    await notificationService.createNotification({
      userId: String(latest.madeBy),
      title: `Counteroffer ${action}ed`,
      message: `${jobEmailDisplayName(req.user, "An Emilist user")} ${action}ed your counteroffer for ${job.title || "your job"}`,
      type: NotificationTypeEnum.job,
      resourceId: String(job._id),
      action: `counteroffer_${action}ed`,
      metadata: {
        jobId: String(job._id),
        applicationId: String(project._id),
      },
    });

    return successResponse(res, StatusCodes.OK, {
      application: project,
      counterOfferSummary: counterOfferSummary(project),
    });
  });

  export const markJobAttentionViewedController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = String(req.user.id);
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job) throw new NotFoundError('Job not found!');
    if (String(job.userId) !== userId) throw new UnauthorizedError('Only the job owner can view job applicant attention!');

    const attention = await jobAttentionService.markAttentionViewed({
      recipientId: userId,
      jobId,
      type: JobAttentionType.NEW_APPLICATION,
      eventIds: req.body.eventIds,
      viewedThrough: req.body.viewedThrough ? new Date(req.body.viewedThrough) : undefined,
    });
    return successResponse(res, StatusCodes.OK, { attention });
  });

  export const markApplicationAttentionViewedController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = String(req.user.id);
    const { applicationId } = req.params;
    const project = await projectService.fetchProjectById(applicationId);
    if (!project) throw new NotFoundError('Application not found!');
    if (String(project.user) !== userId) throw new UnauthorizedError('Only the applicant can view counteroffer attention!');

    const attention = await jobAttentionService.markAttentionViewed({
      recipientId: userId,
      applicationId,
      type: JobAttentionType.COUNTER_OFFER,
      eventIds: req.body.eventIds,
      viewedThrough: req.body.viewedThrough ? new Date(req.body.viewedThrough) : undefined,
    });
    return successResponse(res, StatusCodes.OK, { attention });
  });

  export const listJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job) throw new NotFoundError("Job not found!");
    if (String(job.userId) !== String(userId)) throw new UnauthorizedError("Unauthorized!");

    const data = await jobService.setJobListing(jobId, String(userId), true);
    return successResponse(res, StatusCodes.OK, "Job listed successfully");
  });

  export const delistJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id;
    const { jobId } = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job) throw new NotFoundError("Job not found!");
    if (String(job.userId) !== String(userId)) throw new UnauthorizedError("Unauthorized!");

    const data = await jobService.setJobListing(jobId, String(userId), false);
    return successResponse(res, StatusCodes.OK, "Job delisted successfully");
  });

  export const updateJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const {jobId} = req.params;
    const files = req.files as Express.Multer.File[];
    const updates: IUpdateJob = req.body;

    const job = await jobService.fetchJobById(jobId);
    if(!job) throw new NotFoundError("Job not found!");
    if(String(job.userId) !== String(userId)) throw new UnauthorizedError("Unauthorized!");
    if(job.acceptedApplicationId){
      throw new BadRequestError("You can only edit a job with no accepted applicant!");
    }

    // Map new fields to legacy fields for backward compatibility
    const mappedUpdates = mapJobBodyToLegacy(updates);

    // If jobUrgency is being changed, clear old conditional fields
    if (mappedUpdates.jobUrgency && mappedUpdates.jobUrgency !== (job as any).jobUrgency) {
      sanitizeByUrgency(job.toObject());
      // Also reset on the document itself
      if (mappedUpdates.jobUrgency === JobUrgencyEnum.right_now) {
        (job as any).jobFrequency = undefined;
        (job as any).recurringBudget = undefined;
        (job as any).jobSchedule = undefined;
        (job as any).estimatedBudget = undefined;
        (job as any).startDate = undefined;
        (job as any).endDate = undefined;
      } else if (mappedUpdates.jobUrgency === JobUrgencyEnum.in_future) {
        (job as any).jobFrequency = undefined;
        (job as any).recurringBudget = undefined;
        (job as any).jobDuration = undefined;
        (job as any).totalBudget = undefined;
      } else if (mappedUpdates.jobUrgency === JobUrgencyEnum.regularly) {
        (job as any).jobSchedule = undefined;
        (job as any).estimatedBudget = undefined;
        (job as any).jobDuration = undefined;
        (job as any).totalBudget = undefined;
      }
    }

    // Handle file uploads
    if (files && files.length > 0) {
      const fileObjects = files.map((file) => ({
        id: new mongoose.Types.ObjectId(), 
        url: file.path, 
      }));
      mappedUpdates.jobFiles = [...(job.jobFiles || []), ...fileObjects];
      // Also add to images
      const newImageUrls = files.map((file) => file.path);
      mappedUpdates.images = [...((job as any).images || []), ...newImageUrls];
    }
    
    // Apply updates
    Object.keys(mappedUpdates).forEach((key) => {
      (job as any)[key] = mappedUpdates[key as keyof IUpdateJob];
    });

    await job.save();
    const data = await jobService.fetchJobById(jobId);

    successResponse(res, StatusCodes.OK, data);
  });

  export const jobStatusController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const {projectId} = req.params;
    const {status} = req.body;
    const project = await projectService.fetchProjectById(projectId);
    if(!project){
      throw new NotFoundError("Application not found!");
    }
    const user = await userService.findUserById(project.user);
    if (!user) throw new NotFoundError("Applicant not found!");
    if(project.creator != userId){
      throw new UnauthorizedError("UnAuthorized!")
    }
    const job = await jobService.fetchJobById(String(project.job));
    if(!job) throw new NotFoundError("Job not found!");
    const applicantName = jobEmailDisplayName(user, "there");
    const jobOwnerName = jobEmailDisplayName(req.user, "The job owner");
    const emailJobTitle = job.title || "the job";


    if (status == ProjectStatusEnum.pending || (status as any) == "applied" || status == ProjectStatusEnum.applied){
    job.status = JobStatusEnum.listed;
    project.status = ProjectStatusEnum.applied;

    }else if (status == ProjectStatusEnum.accepted){
      if ((project as any).counterOffers?.length) {
        throw new BadRequestError("Use the counteroffer response endpoint to accept the negotiated bid!");
      }
      jobService.activateAcceptedApplication(job, project);

      if (job.type === JobType.biddable && project.biddableDetails) {
        job.maximumPrice = project.biddableDetails.maximumPrice;
  
        project.biddableDetails.milestones.forEach((projectMilestone: { milestoneId: string; amount: number; achievement: string }) => {
          const jobMilestone = job.milestones.find((m: any) => m._id.toString() === projectMilestone.milestoneId);
  
          if (jobMilestone) {
            jobMilestone.amount = projectMilestone.amount;
            jobMilestone.achievement = projectMilestone.achievement;

          }
        });
      }

      await projectService.updateRejectProject(projectId, String(job._id));

      const applicationStatus = "accepted";

    const notificationPayload = {
      userId: project.user,
      title: `Job application ${applicationStatus }`,
      message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
      type: NotificationTypeEnum.job,
      resourceId: String(job._id),
      action: "application_accepted",
      metadata: { jobId: String(job._id), applicationId: String(project._id) },
    }
    const {html, subject} = acceptJobApplicationMessage(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
    await sendEmail(user.email, subject, html);
    await notificationService.createNotification(notificationPayload);

    }else if(status == ProjectStatusEnum.rejected){
      project.rejectedAt = new Date();
      project.status = status;

      const applicationStatus = "rejected";

    const notificationPayload = {
      userId: project.user,
      title: `Job application ${applicationStatus }`,
      message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
      type: NotificationTypeEnum.job,
      resourceId: String(job._id),
      action: "application_rejected",
      metadata: { jobId: String(job._id), applicationId: String(project._id) },
    }
    const {html, subject} = acceptJobApplicationMessage(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
    await sendEmail(user.email, subject, html);
    await notificationService.createNotification(notificationPayload);

    }else if(status == ProjectStatusEnum.pause){
      job.status = JobStatusEnum.paused;
      job.pausedDate= new Date();

      job.milestones.forEach((milestone: IMilestone) => {
        if (milestone.status !== MilestoneEnum.completed && milestone.status !== MilestoneEnum.pending) {
          milestone.status = MilestoneEnum.paused;
        }
      });
      const applicationStatus = "paused";

      const notificationPayload = {
        userId: project.user,
        title: `Job ${applicationStatus }`,
        message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
        type: NotificationTypeEnum.job,
        resourceId: String(job._id),
        action: "job_paused",
        metadata: { jobId: String(job._id), applicationId: String(project._id) },
      }
      const {html, subject} = acceptJobApplicationMessage(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
      await sendEmail(user.email, subject, html);
      await notificationService.createNotification(notificationPayload);

    } else if (status == ProjectStatusEnum.unpause){
      job.status = JobStatusEnum.active;
      job.milestones.forEach((milestone: IMilestone) => {
        if (milestone.status === MilestoneEnum.paused) {
          milestone.status = MilestoneEnum.active; 
        }
      });
      const applicationStatus = "unpaused";

      const notificationPayload = {
        userId: project.user,
        title: `Job application ${applicationStatus }`,
        message: `${jobOwnerName} ${applicationStatus} your job application titled: ${emailJobTitle}`,
        type: NotificationTypeEnum.job,
        resourceId: String(job._id),
        action: "job_unpaused",
        metadata: { jobId: String(job._id), applicationId: String(project._id) },
      }
      const {html, subject} = acceptJobApplicationMessage(applicantName, jobOwnerName, emailJobTitle, applicationStatus);
      await sendEmail(user.email, subject, html);
      await notificationService.createNotification(notificationPayload);
    }

    await project.save();
    if ([ProjectStatusEnum.accepted, ProjectStatusEnum.rejected, ProjectStatusEnum.pause, ProjectStatusEnum.unpause].includes(status)) {
      await jobAttentionService.resolveApplicationAttention({
        recipientId: String(userId),
        applicationId: String(project._id),
        type: JobAttentionType.NEW_APPLICATION,
      });
    }
    // If every application is now rejected/cancelled and none accepted, revert job to listed.
    try {
      if (status == ProjectStatusEnum.rejected) {
        const ProjectModel = Project;
        const remaining = await ProjectModel.countDocuments({ job: job._id, status: { $nin: [ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
        if (remaining === 0 && !job.acceptedApplicationId) {
          job.status = JobStatusEnum.listed;
        } else if (remaining > 0 && String(job.status) === String(JobStatusEnum.listed)) {
          job.status = JobStatusEnum.in_review;
        }
      }
    } catch (e) {}
    await job.save()
    const data = await jobService.fetchJobById(String(job._id));
    successResponse(res, StatusCodes.OK, data);
  });

export const fetchJobByStatusController = catchAsync(async (req: JwtPayload, res: Response) => {
  const userId = req.user.id;
  const { status, orderBy = "newest", page = 1, limit = 10 } = req.query;
  const pageNumber = Number(page);
  const limitNumber = Number(limit);
  const now = new Date();
  let data: any = [];

  const jobs = await jobService.fetchJobsByUserId(
    userId,
    String(orderBy).toLowerCase() as jobService.JobOrderBy,
  );

  const processedJobs = jobs.map((job: any) => {
    const totalMilestones = job.milestones?.length || 0;

    const progressMilestones =
      job.milestones?.filter(
        (m: any) => m.status === MilestoneEnum.completed
      ).length || 0;

    const milestoneProgress = `${progressMilestones}/${totalMilestones}`;
    const overallDueDate = jobService.calculateJobDueDate(job);
    const currentMilestoneIndex = (job.milestones || []).findIndex((milestone: any) =>
      milestone.status === MilestoneEnum.active || milestone.status === MilestoneEnum.paused,
    );
    const currentMilestoneDueDate = currentMilestoneIndex >= 0
      ? jobService.calculateJobDueDate({
        ...(typeof job.toObject === 'function' ? job.toObject() : job),
        milestones: job.milestones.slice(0, currentMilestoneIndex + 1),
      })
      : null;
    const isOverdue = jobService.resolveJobLifecycleStatus(job, now) === JobStatusEnum.overdue;

    return {
      ...(typeof job.toObject === 'function' ? job.toObject() : job),
      milestoneProgress,
      overallDueDate,
      currentMilestoneDueDate,
      isOverdue,
    };
  });

  if (status === JobStatusEnum.pending || (status as any) === JobStatusEnum.listed || (status as any) === "listed") {
    const sLower = String(status).toLowerCase().trim();
    if (sLower === "listed") {
      data = processedJobs.filter((job: any) => job.status === JobStatusEnum.pending || (job.status as any) === JobStatusEnum.listed || (job.status as any) === "listed");
    } else if (sLower === "in review" || sLower === "in_review") {
      data = processedJobs.filter((job: any) => (job.status as any) === JobStatusEnum.in_review || (job.status as any) === "in review");
    } else {
      data = processedJobs.filter((job: any) => job.status === JobStatusEnum.pending || (job.status as any) === JobStatusEnum.listed || (job.status as any) === "listed" || (job.status as any) === JobStatusEnum.in_review || (job.status as any) === "in review");
    }
  }

  if ((status as any) === JobStatusEnum.in_review || (status as any) === "in review" || (status as any) === "in_review") {
    data = processedJobs.filter((job: any) => (job.status as any) === JobStatusEnum.in_review || (job.status as any) === "in review");
  }

  if (status === JobStatusEnum.complete) {
    data = processedJobs.filter((job: any) => job.status === JobStatusEnum.complete);
  }

  if (status === JobStatusEnum.active) {
    data = processedJobs.filter((job: any) => {
      return jobService.resolveJobLifecycleStatus(job, now) === JobStatusEnum.active;
    });
  }

  if (status === JobStatusEnum.paused) {
    data = processedJobs.filter((job: any) => job.status === JobStatusEnum.paused);
  }

  if (status === JobStatusEnum.overdue) {
    data = processedJobs.filter(
      (job: any) => jobService.resolveJobLifecycleStatus(job, now) === JobStatusEnum.overdue,
    );
  }

  const totalJobs = data.length;
  const totalPages = Math.ceil(totalJobs / limitNumber);
  const startIndex = (pageNumber - 1) * limitNumber;
  const paginatedJobs = data.slice(startIndex, startIndex + limitNumber);

  return successResponse(res, StatusCodes.OK, {
    jobs: paginatedJobs,
    totalJobs,
    totalPages,
    currentPage: pageNumber,
    limit: limitNumber,
  });
});



  
  export const deleteFileController = catchAsync(async (req: JwtPayload, res: Response) => {
    const {jobId, fileId} = req.params;
    const job = await jobService.fetchJobById(jobId);
    if (!job) {
      throw new NotFoundError('Job not found');
    }

    job.jobFiles = job.jobFiles.filter((file: any) => file.id.toString() !== fileId);

    await job.save();

    return successResponse(res, StatusCodes.OK, "Image deleted successfully");
  });

  export const acceptDirectJobController = catchAsync(async (req: JwtPayload, res: Response) => {
    const {projectId} = req.params;
    const {status, businessId} = req.body;
    const user = req.user;
    const project = await projectService.fetchProjectById(projectId);
    if(!project){
      throw new NotFoundError("Application not found!");
    }
    if(String(project.user) !== String(user.id) ){
      throw new BadRequestError("Unauthorized!");
    }
    const job = await jobService.fetchJobById(String(project.job));
    if(!job)  {
      throw new NotFoundError("Job not found!")
    }
    if(status == ProjectStatusEnum.accepted){
      let acceptedBusiness: any = null;
      if (businessId) {
        acceptedBusiness = await businessService.fetchSingleBusiness(String(businessId));
      } else if (project.businessId) {
        acceptedBusiness = await businessService.fetchSingleBusiness(String(project.businessId));
      } else {
        const businesses = await businessService.fetchUserBusiness(String(user.id));
        acceptedBusiness = businesses[0] || null;
      }
      if (!acceptedBusiness) throw new BadRequestError("Create or select your artisan business before accepting this direct job!");
      if (String((acceptedBusiness.userId as any)?._id || acceptedBusiness.userId) !== String(user.id)) {
        throw new UnauthorizedError("The selected business does not belong to you!");
      }
      jobService.activateAcceptedApplication(job, project);
      project.businessId = acceptedBusiness._id;
      project.directJobStatus= ProjectStatusEnum.accepted;
      
    }else if(status == ProjectStatusEnum.rejected){
      project.status= ProjectStatusEnum.rejected;
      project.directJobStatus= ProjectStatusEnum.rejected;
      job.acceptedApplicationId = undefined;
      job.status = JobStatusEnum.listed;
      job.type = JobType.regular;
    };
    await project.save();
    // If every application is now rejected/cancelled and none accepted, revert job to listed.
    try {
      if (status == ProjectStatusEnum.rejected) {
        const ProjectModel = Project;
        const remaining = await ProjectModel.countDocuments({ job: job._id, status: { $nin: [ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
        if (remaining === 0 && !job.acceptedApplicationId) {
          job.status = JobStatusEnum.listed;
        } else if (remaining > 0 && String(job.status) === String(JobStatusEnum.listed)) {
          job.status = JobStatusEnum.in_review;
        }
      }
    } catch (e) {}
    await job.save();
    const jobOwner = await userService.findUserById(job.userId);

    const applicationStatus = status;

    const notificationPayload = {
      userId: job.userId,
      title: `Direct job ${applicationStatus }`,
      message: `${jobEmailDisplayName(req.user, "The assigned professional")} ${applicationStatus} your direct job with ID: ${job._id}`,
      type: NotificationTypeEnum.job,
      resourceId: String(job._id),
      action: `direct_job_${applicationStatus}`,
      metadata: { jobId: String(job._id), applicationId: String(project._id) },
    }

    const {html, subject} = acceptDirectJobApplicationMessage(
      jobEmailDisplayName(jobOwner, "there"),
      jobEmailDisplayName(user, "The assigned professional"),
      String(job._id),
    );
    await sendEmail(jobOwner!.email, subject,html); 
    await notificationService.createNotification(notificationPayload);
    return  successResponse(res, StatusCodes.OK, "Status changed successfully");
  });
  export const fetchUserAppliedJobsController = catchAsync(async (req: JwtPayload, res: Response) => {
    const user = req.user;
    const{status, search = null, title, location, category, service} = req.query;

    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 10;
    const skip = (page - 1) * limit;
    const statusEnum = status ? status : null;
    const filters = {
      title, 
      location, 
      category, 
      service
    }; 
   const data = await jobService.fetchUserJobApplications(user.id, skip, limit,statusEnum, page, search, filters)
   return  successResponse(res, StatusCodes.OK, data);
  });
  export const fetchApplicationByStatusController  = catchAsync(async (req: JwtPayload, res: Response) => {
    const user = req.user;
    const{status} = req.query;

    const page = parseInt(req.query.page as string, 10) || 1;
    const limit = parseInt(req.query.limit as string, 10) || 10;
    const skip = (page - 1) * limit;

   const data = await jobService.fetchUserApplications(user.id, skip, limit,status, page)
   return  successResponse(res, StatusCodes.OK, data);
  });
  export const updateMilestoneStatusController = catchAsync(async (req: JwtPayload, res: Response) => {
    const user = req.user;
    const {milestoneId, jobId} = req.params;
    const {status, note, additionalAmount} = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if(!job)  {
      throw new NotFoundError("Job not found!")
    }
    if(job.status == JobStatusEnum.pending || (job.status as any) == JobStatusEnum.listed){
      throw new BadRequestError("You cannot update a listed job milestone");
    }
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if(!project){
      throw new NotFoundError("Application not found!");
    }
    if(String(project.user) !== String(user.id)){
      throw new UnauthorizedError("Unauthorized!");
    }
    const milestoneIndex = job.milestones.findIndex(
      (milestone: any) => String(milestone._id) === String(milestoneId)
    );
  
    if (milestoneIndex === -1) {
      throw new NotFoundError("Milestone not found");
    }
  
    const milestone = job.milestones[milestoneIndex];
    
    milestone.status = status as MilestoneEnum;
  
    const invoiceWasAlreadyRaised = Boolean(milestone.invoice?.invoiceRaised);
    let invoiceRaisedNow = false;
    if (status === MilestoneEnum.completed) {
      const nextMilestone = job.milestones[milestoneIndex + 1];
      if (nextMilestone && nextMilestone.status === MilestoneEnum.pending) {
        nextMilestone.status = MilestoneEnum.active;
      }

      if(note){
        milestone.invoice.note = note;
      }
      if(additionalAmount){
      milestone.invoice.additionalAmount = additionalAmount;
      }
      jobService.raiseMilestoneInvoice(milestone.invoice);
      invoiceRaisedNow = !invoiceWasAlreadyRaised;
      if (invoiceRaisedNow) {
        milestone.invoice.paymentReminderLastSentAt = milestone.invoice.issuedAt || new Date();
        milestone.invoice.paymentReminderCount = 1;
      }
    }
    
    if(!milestone) throw new NotFoundError("Milestone not found");
    milestone.status = status as  MilestoneEnum;
    await job.save();
    if (invoiceRaisedNow) {
      const owner = await authService.findUserWithoutDetailsById(String(job.userId));
      if (owner) {
        try {
          await invoicePaymentReminderService.sendInvoicePaymentReminder(job, milestone, owner, true);
        } catch (error) {
          console.error("Could not create invoice payment reminder:", error);
        }
      }
    }
    const data = await jobService.fetchJobById(String(jobId));

    return  successResponse(res, StatusCodes.OK, data);
  });

  export const rejectMilestoneController = catchAsync(async (req: JwtPayload, res: Response) => {
    const { jobId, milestoneId } = req.params;
    const { reason } = req.body;
    const job = await jobService.fetchJobById(String(jobId));

    if (!job) throw new NotFoundError('Job not found!');
    if (String(job.userId) !== String(req.user.id)) {
      throw new UnauthorizedError('Only the job owner can reject a milestone!');
    }

    const milestoneIndex = job.milestones.findIndex(
      (item: any) => String(item._id) === String(milestoneId),
    );
    if (milestoneIndex === -1) throw new NotFoundError('Milestone not found!');

    const milestone = job.milestones[milestoneIndex];
    if (milestone.status !== MilestoneEnum.completed) {
      throw new BadRequestError('Only a completed milestone can be rejected!');
    }
    if (milestone.paymentStatus === MilestonePaymentStatus.paid) {
      throw new BadRequestError('A paid milestone cannot be rejected!');
    }

    jobService.rejectCompletedMilestone(milestone, reason);
    const nextMilestone = job.milestones[milestoneIndex + 1];
    if (nextMilestone?.status === MilestoneEnum.active
      && nextMilestone.paymentStatus !== MilestonePaymentStatus.paid) {
      nextMilestone.status = MilestoneEnum.pending;
    }
    job.status = JobStatusEnum.active;

    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if (project && project.status === ProjectStatusEnum.completed) {
      project.status = ProjectStatusEnum.accepted;
      await project.save();
    }

    await job.save();
    const data = await jobService.fetchJobById(String(jobId));
    return successResponse(res, StatusCodes.OK, data);
  });
  export const requestForQuoteController = catchAsync(async (req: JwtPayload, res: Response) => {
    const {jobId} = req.params;
    const loggedInUser =  req.user;
    const job = await jobService.fetchJobById(String(jobId));
    if(!job)  {
      throw new NotFoundError("Job not found!")
    }
    if(String(loggedInUser.id) !== String(job.userId)){
      throw new UnauthorizedError("Unauthorized");

    }
    if (job.status !== JobStatusEnum.active && job.status !== JobStatusEnum.paused) {
      throw new BadRequestError("You can only request for quote on an active or paused job!");
    }
    job.isRequestForQuote = true;

    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    const user = await authService.findUserById(String(project?.user));
    if(!user) throw new NotFoundError("user not found!");
    await job.save();

    const { html, subject } = requestForQuoteMessage(
      jobEmailDisplayName(user, "there"),
      jobEmailDisplayName(req.user, "The job owner"),
      String(job._id),
    );
    await sendEmail(user.email, subject, html); 

    return  successResponse(res, StatusCodes.OK, 'Request for quote sent successfully');
  });
  export const postQuoteController = catchAsync(async (req: JwtPayload, res: Response) => {
    const loggedInUser =  req.user;
    const {milestones, jobId, totalAmount} = req.body;
    const job = await jobService.fetchJobById(String(jobId));
    if(!job)  {
      throw new NotFoundError("Job not found!")
    }
    if(String(loggedInUser.id) === String(job.userId)){
      throw new UnauthorizedError("You cannot post a quote on your own job!");

    }
    if (job.status !== JobStatusEnum.active && job.status !== JobStatusEnum.paused) {
      throw new BadRequestError("You can only post quote on an active or paused job!");
    }
    if(!job.isRequestForQuote){
      throw new BadRequestError("You cannot post a quote on this job");
    }
    const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
    if(!project){
      throw new NotFoundError("Project not found!");
    }
    project.quote = {
      milestones: milestones.map((milestone: any) => ({
        milestoneId: milestone.milestoneId,
        amount: milestone.amount,
        achievement: milestone.achievement,
      })),
      totalAmount: totalAmount,
      postedAt: new Date()
    }
    
     await project.save();
    const user = await authService.findUserById(String(job.userId));
    if(!user) throw new NotFoundError("user not found!");
   await job.save();

    const { html, subject } = postQuoteMessage(
      jobEmailDisplayName(user, "there"),
      jobEmailDisplayName(req.user, "The assigned professional"),
      String(job._id),
    );
    await sendEmail(user.email, subject, html); 

    return  successResponse(res, StatusCodes.OK, 'Quote sent successfully');
  });

  export const acceptQuoteController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user.id; 
    const {projectId} = req.params;
    const {status} = req.body;
    const project = await projectService.fetchProjectById(projectId);

    if(!project){
      throw new NotFoundError("Application not found!");
    }
    if(project.creator != userId){
      throw new UnauthorizedError("UnAuthorized!")
    }
    const job = await jobService.fetchJobById(String(project.job));
    if(!job) throw new NotFoundError("Job not found!");

    project.quote.status = status as QuoteStatusEnum;
    if (status == QuoteStatusEnum.accepted){
      job.status = JobStatusEnum.active;
      project.quote.acceptedAt = new Date();

      if (job.type === JobType.biddable) {
        job.maximumPrice = project.quote.totalAmount;
      } else {
        job.budget = project.quote.totalAmount;
      };

        project.quote.milestones.forEach((projectMilestone: { milestoneId: string; amount: number; achievement: string }) => {
          const jobMilestone = job.milestones.find((m: any) => m._id.toString() === projectMilestone.milestoneId);
  
          if (jobMilestone) {
            jobMilestone.amount = projectMilestone.amount;
            jobMilestone.achievement = projectMilestone.achievement;

          }
        });
      }else if(status == QuoteStatusEnum.rejected){
      project.quote.rejectedAt = new Date();
    }

    await project.save();
    // If every application is now rejected/cancelled and none accepted, revert job to listed.
    try {
      if (status == ProjectStatusEnum.rejected) {
        const ProjectModel = Project;
        const remaining = await ProjectModel.countDocuments({ job: job._id, status: { $nin: [ProjectStatusEnum.rejected, "rejected", "cancelled"] } });
        if (remaining === 0 && !job.acceptedApplicationId) {
          job.status = JobStatusEnum.listed;
        } else if (remaining > 0 && String(job.status) === String(JobStatusEnum.listed)) {
          job.status = JobStatusEnum.in_review;
        }
      }
    } catch (e) {}
    await job.save()
    const data = await jobService.fetchJobById(String(job._id));
    return successResponse(res, StatusCodes.OK, data);
  });
  export const updateMilestonePaymentController = catchAsync( async (req:JwtPayload, res: Response) => {
    const {amountPaid, paymentMethod, date, jobId,milestoneId, note } = req.body;

    if(!jobId && !milestoneId){
        throw new NotFoundError("Ids required!");
    };
    const job = await jobService.fetchJobById(String(jobId));
    if(!job) throw new NotFoundError("Job not found!");
    if(String(job.userId) !== String(req.user.id)) throw new BadRequestError("Unauthorized!");
    const milestone = job.milestones.find((milestone: any) => String(milestone._id) === milestoneId);
    if (!milestone) {
        throw new NotFoundError("Milestone not found within this job!");
    }

    milestone.paymentInfo = {
        amountPaid,
        paymentMethod,
        date,
        note,
    };
    if(req.file){
      milestone.paymentInfo.paymentReciept = req.file.path;
    }
    milestone.paymentStatus = MilestonePaymentStatus.paid;
    milestone.invoice.reviewStatus = 'paid';

    if (jobService.areAllMilestonesCompletedAndPaid(job.milestones)) {
      job.status = JobStatusEnum.complete;
      const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
      if (project) {
        project.status = ProjectStatusEnum.completed;
        await project.save();
      }
    }

    await job.save();
    const data = await jobService.fetchJobById(String(jobId));

    return   successResponse(res,StatusCodes.OK, data);
});

export const jobAnalyticsController = catchAsync( async(req:JwtPayload, res: Response) =>{
  const { startDate, endDate, year, month } = req.query;
  const userId = req.user._id;
  const data = await jobService.jobAnalytics( year, month ,startDate, endDate, userId);

  return successResponse(res,StatusCodes.OK, data);

})

export const closeContractController = catchAsync( async(req:JwtPayload, res: Response) =>{
  const userId = req.user._id;
  const {jobId} = req.params;
  const {rating, note, rateCommunication, isRecommendVendor} = req.body;

  const job = await jobService.fetchJobById(String(jobId));
  if (!job) throw new NotFoundError('Job not found!');
  const contractClosure = jobService.jobContractClosureSummary(job, String(userId));
  if(!contractClosure.isJobOwner){
    throw new UnauthorizedError("Unauthorized!");
  }
  if (contractClosure.isAlreadyClosed) throw new BadRequestError('Contract is already closed!');
  if (contractClosure.hasUnresolvedDispute) {
    throw new BadRequestError('This contract cannot be closed while a milestone dispute is unresolved.');
  }
  if (!contractClosure.hasMilestones || !contractClosure.allMilestonesCompleted || !contractClosure.allMilestonesPaid) {
    throw new BadRequestError('All milestones must be completed and paid before closing the contract.');
  }
  if(job.status !== JobStatusEnum.complete){
    job.status = JobStatusEnum.complete;
  }
  const project = await projectService.fetchProjectById(String(job.acceptedApplicationId));
  if(!project){
    throw new NotFoundError("Project not found!");
  }
  const business = await businessService.fetchSingleBusiness(String(project.businessId));
  if(!business) {
    throw new NotFoundError("Business not found!");
  };
  project.status = ProjectStatusEnum.completed;
  job.isClosed = true;

  const payload ={
    businessId: project.businessId,
    userId, 
    rating, 
    comment: note,
    rateCommunication,
    isRecommendVendor
};
const data = await reviewService.addReview(payload);
  await job.save();
  await project.save();
  await business.reviews?.push(data._id);
  await business.save();

  try {
    const artisan = await authService.findUserByIdAlone(String(project.user));
    if (artisan?.email) {
      const artisanName = [artisan.firstName, artisan.lastName].filter(Boolean).join(" ")
        || artisan.userName
        || artisan.email.split("@")[0];
      const ownerName = [req.user?.firstName, req.user?.lastName].filter(Boolean).join(" ")
        || req.user?.userName
        || req.user?.email?.split("@")[0]
        || "the job owner";
      const reviewUrl = buildFrontendUrl(config.frontendUrl);
      const { subject, html } = contractClosedReviewOwnerMessage(
        artisanName,
        ownerName,
        String(job.title || "your completed job"),
        reviewUrl,
      );
      await sendEmail(artisan.email, subject, html);
    }
  } catch (error) {
    console.error("Failed to send the contract-closed review reminder:", error);
  }

  return successResponse(res,StatusCodes.OK, "Job closed successfully");

});

export const reviewJobOwnerController = catchAsync(async (req: JwtPayload, res: Response) => {
  const reviewerId = String(req.user._id);
  const job = await jobService.fetchJobById(String(req.params.jobId));
  if (!job) throw new NotFoundError("Job not found!");
  if (!job.isClosed) throw new BadRequestError("The contract must be closed before the job owner can be reviewed");

  const project: any = await projectService.fetchProjectById(String(job.acceptedApplicationId));
  if (!project) throw new NotFoundError("Accepted project not found!");
  if (String(project.user?._id || project.user) !== reviewerId) {
    throw new UnauthorizedError("Only the accepted artisan can review the job owner");
  }

  const ownerId = String((job.userId as any)?._id || job.userId);
  if (await reviewService.findJobOwnerReview(String(job._id), reviewerId, ownerId)) {
    throw new BadRequestError("You have already reviewed this job owner for this job");
  }

  const review = await reviewService.addReview({
    jobId: job._id,
    projectId: project._id,
    userId: reviewerId,
    reviewedUserId: ownerId,
    rating: req.body.rating,
    comment: req.body.comment,
    rateCommunication: req.body.rateCommunication,
    isRecommendVendor: req.body.isRecommendOwner,
  });
  return successResponse(res, StatusCodes.CREATED, {
    review,
    hasReviewedJobOwner: true,
    canReviewJobOwner: false,
  });
});

export const fetchJobCountsController = catchAsync( async(req:JwtPayload, res: Response) =>{
  const userId = req.user._id;
  const data = await jobService.fetchJobCount( String(userId));

  return  successResponse(res,StatusCodes.OK, data);
});
export const fetchProjectCountsController = catchAsync( async(req:JwtPayload, res: Response) =>{
  const userId = req.user._id;
  const data = await jobService.fetchProjectCounts( String(userId));

  return successResponse(res,StatusCodes.OK, data);
});
export const projectAnalyticsController = catchAsync( async(req:JwtPayload, res: Response) =>{
  const { startDate, endDate, year, month } = req.query;
  const userId = req.user._id;
  const data = await jobService.projectAnalytics( year, month ,startDate, endDate, userId);

  return successResponse(res,StatusCodes.OK, data);

});
export const muteJobController = catchAsync( async(req:JwtPayload, res: Response) =>{
  const { jobId } = req.params;
  const userId = req.user._id;

  const job = await jobService.fetchJobById(jobId);
  if(!job) {
    throw new NotFoundError("Job not found!");
  }
if(String(userId) === String(job.userId)){
  throw new BadRequestError("You cannot mute your own job!");
}
const user = await userService.findUserById(userId);
const isMuted = user?.mutedJobs.includes(jobId);

if (isMuted) {
  return successResponse(res, StatusCodes.OK, "Job is already muted.");
}

  user!.mutedJobs.push(jobId)
  await user?.save()
  return successResponse(res,StatusCodes.OK, "Job muted successfully");

});

export const jobLeadsController = catchAsync( async(req:JwtPayload, res: Response)=>{
  const {page, limit} = req.query;
  const userId = req.user._id;
   const subscription = await subscriptionService.getActiveSubscription(userId);
    
      if (!subscription) {
          throw new BadRequestError("You do not have an active subscription.");
      }
      const plan = subscription.planId.name; 
    if(plan === PlanEnum.basic){
       throw new BadRequestError("Basic subscription does not include the ability to fetch leads.");
    }      

const data = await jobService.fetchJobLeads(userId,page , limit );
return successResponse(res,StatusCodes.OK, data);


});

export const createRecurringJobController = catchAsync( async (req: JwtPayload, res: Response) => {
  const { frequency, startDate, endDate, reminderDates} = req.body;
  const jobDetails = req.body;
  const appliedUser = req.body.artisan;
  const files = req.files as Express.Multer.File[];
  if (files && files.length > 0) {
    const fileObjects = files.map((file) => ({
      id: new mongoose.Types.ObjectId(),
      url: file.path,
    }));
    jobDetails.jobFiles = fileObjects;
  }

  const user = await authService.findUserByEmailOrUserNameDirectJob(appliedUser);
  if(!user) throw new NotFoundError("User not found!");
  
    const userId = req.user.id;
    jobDetails.userId = userId;
    if(!jobDetails.type){
      jobDetails.type = JobType.direct;
    }
    const data = await jobService.createJob(jobDetails);

    const payload:any = {
      job: data._id,
      user: user._id,
      creator: userId,
      directJobStatus: ProjectStatusEnum.pending,
    };
     const project = await projectService.createProject(payload);
     data.applications = [];
     data.applications!.push(String(project._id));
     await data.save();
     const { html, subject } = directJobApplicationMessage(
       jobEmailDisplayName(user, "there"),
       jobEmailDisplayName(req.user, "An Emilist customer"),
       String(data._id),
     );
     await sendEmail(user.email, subject, html); 

  const nextMaintenanceDate = calculateNextMaintenanceDate(new Date(startDate), frequency);

  const recurringPayload: IRecurringJob = {
    jobId: data._id,
    frequency,
    startDate: new Date(startDate),
    endDate: new Date(endDate),
    nextMaintenanceDate,
    childJobs: [],
    reminderDates, 
  };

  const recurringJob = await jobService.createRecurringJob(recurringPayload);


  return successResponse(res,StatusCodes.CREATED, recurringJob);

});

export const convertJobToRecurringController = catchAsync(async (req: JwtPayload, res: Response) => {
  const { jobId } = req.params;
  const { frequency, startDate, endDate, reminderDates } = req.body;
  const job: any = await jobService.fetchJobByIdWithUserId(jobId);

  if (!job) throw new NotFoundError('Job not found');
  if (String(job.userId) !== String(req.user._id)) {
    throw new ForbiddenError('You can only convert a job that you own');
  }
  if ([JobStatusEnum.draft, JobStatusEnum.in_review, JobStatusEnum.cancelled].includes(job.status)) {
    throw new BadRequestError(`A job with status ${job.status} cannot be converted to a recurring job`);
  }

  const assignedArtisanId = job.acceptedApplicationId?.user?._id || job.acceptedApplicationId?.user;
  if (!assignedArtisanId) {
    throw new BadRequestError('The job must have an accepted artisan before it can become recurring');
  }

  const existingPlan = await jobService.fetchRecurringJobBySourceJob(jobId);
  if (existingPlan) throw new BadRequestError('This job is already recurring');

  const normalizedStartDate = new Date(startDate);
  const normalizedEndDate = new Date(endDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (normalizedStartDate < today) throw new BadRequestError('Start date cannot be in the past');

  const nextMaintenanceDate = calculateNextMaintenanceDate(normalizedStartDate, frequency);
  if (nextMaintenanceDate > normalizedEndDate) {
    throw new BadRequestError('The recurrence end date must include at least one maintenance occurrence');
  }

  const recurringJob = await jobService.createRecurringJob({
    jobId: job._id,
    frequency,
    startDate: normalizedStartDate,
    endDate: normalizedEndDate,
    nextMaintenanceDate,
    childJobs: [],
    reminderDates: (reminderDates || []).map((item: any) => ({
      day: new Date(item.day).toISOString().slice(0, 10),
      reminded: false,
    })),
  } as IRecurringJob);

  try {
    job.isRecurring = true;
    job.recurringJobId = recurringJob._id;
    await job.save();
  } catch (error) {
    await recurringJob.deleteOne();
    throw error;
  }

  return successResponse(res, StatusCodes.CREATED, {
    sourceJobId: job._id,
    isRecurring: true,
    recurringJob,
    assignedArtisanId,
  });
});

export const fetchAllRecurringJobsController = catchAsync( async (req: JwtPayload, res: Response) => {
  const userId = req.user._id;
  const limit = req.query.limit ? Number(req.query.limit) : 10;
  const page = req.query.page ? Number(req.query.page) : 1;
  const {totalJobs, jobs} = await jobService.fetchAllRecurringJobs(userId, limit, page);
  const recurringJob = {
    page,
    limit,
    totalJobs,
    jobs
  }
  return successResponse(res, StatusCodes.OK, recurringJob);

});
