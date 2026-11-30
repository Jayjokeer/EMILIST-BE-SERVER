import { IJob, IMilestone, IRecurringJob } from "../interfaces/jobs.interface";
import Jobs from "../models/jobs.model";
import  JobLike  from "../models/joblike.model";
import Project from "../models/project.model";
import { BadRequestError, NotFoundError } from "../errors/error";
import { JobStatusEnum, JobType, MilestoneEnum, MilestonePaymentStatus } from "../enums/jobs.enum";
import { ProjectStatusEnum } from "../enums/project.enum";
import { add, format, startOfDay } from 'date-fns';
import moment from "moment";
import * as userService from './auth.service';
import { PipelineStage, Types } from 'mongoose';
import Business from "../models/business.model";
import RecurringJob from "../models/recurring-job.model";
import * as reviewService from './review.service';
import * as jobAttentionService from './job-attention.service';
import Transaction from "../models/transaction.model";
import { PaymentMethodEnum, ServiceEnum, TransactionEnum } from "../enums/transaction.enum";

export const resolveJobOwnerName = (owner: any): string | null => {
  if (!owner) return null;

  const fullName = [owner.firstName, owner.lastName]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim())
    .join(" ");

  if (fullName) return fullName;
  if (typeof owner.fullName === "string" && owner.fullName.trim()) return owner.fullName.trim();
  if (typeof owner.userName === "string" && owner.userName.trim()) return owner.userName.trim();
  if (typeof owner.email === "string" && owner.email.includes("@")) return owner.email.split("@")[0];
  return null;
};

export const jobCancellationBlockReason = (job: any): string | null => {
  if (!job) return "Job not found";
  if (job.status === JobStatusEnum.cancelled) return "Job has already been cancelled";
  if (job.isClosed || job.status === JobStatusEnum.complete) {
    return "A completed or closed job cannot be cancelled";
  }

  const milestones = Array.isArray(job.milestones) ? job.milestones : [];
  if (milestones.some((milestone: any) => milestone?.invoice?.disputeStatus === "open")) {
    return "Resolve all milestone disputes before cancelling this job";
  }
  if (milestones.some((milestone: any) =>
    [MilestonePaymentStatus.paid, MilestonePaymentStatus.processing].includes(milestone?.paymentStatus)
  )) {
    return "A job with a paid or processing milestone cannot be cancelled; contact support instead";
  }

  return null;
};

export const hasBlockingJobTransaction = async (jobId: string): Promise<boolean> => {
  const transaction = await Transaction.exists({
    jobId,
    serviceType: ServiceEnum.job,
    status: { $in: [TransactionEnum.pending, TransactionEnum.processing, TransactionEnum.completed] },
  });
  return Boolean(transaction);
};

export const normalizeJobStatus = (status?: string | null): string | null => {
  if (!status) return null;
  const value = String(status).toLowerCase().trim();
  if (value === 'pending') return JobStatusEnum.listed;
  return status as string;
};

export const normalizeProjectStatus = (status?: string | null): string | null => {
  if (!status) return null;
  const value = String(status).toLowerCase().trim();
  if (value === 'pending') return ProjectStatusEnum.applied;
  return status as string;
};

const validDate = (value: unknown): Date | null => {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value) : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};

const addDuration = (date: Date, amount: number, period?: string): Date => {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return date;
  switch (String(period || '').toLowerCase()) {
    case 'hour':
    case 'hours': return add(date, { hours: value });
    case 'day':
    case 'days': return add(date, { days: value });
    case 'week':
    case 'weeks': return add(date, { weeks: value });
    case 'month':
    case 'months': return add(date, { months: value });
    case 'year':
    case 'years': return add(date, { years: value });
    default: return date;
  }
};

/**
 * The accepted timestamp is the lifecycle source of truth. A future scheduled
 * date wins when work is not intended to begin immediately.
 */
export const getJobLifecycleStartDate = (job: any): Date | null => {
  const acceptedAt = validDate(job?.acceptedAt);
  const legacyStart = validDate(job?.startDate);
  const scheduledStart = validDate(job?.jobSchedule?.startDate);
  const candidates = [acceptedAt, legacyStart, scheduledStart].filter((date): date is Date => Boolean(date));
  if (!candidates.length) return null;
  return new Date(Math.max(...candidates.map(date => date.getTime())));
};

/** Calculates one consistent due date for list, count and analytics endpoints. */
export const calculateJobDueDate = (job: any): Date | null => {
  const start = getJobLifecycleStartDate(job);
  if (!start) return null;

  const milestones = Array.isArray(job?.milestones) ? job.milestones : [];
  const milestonesWithDuration = milestones.filter((milestone: any) =>
    Number(milestone?.timeFrame?.number) > 0 && milestone?.timeFrame?.period,
  );
  if (milestonesWithDuration.length) {
    return milestonesWithDuration.reduce(
      (dueDate: Date, milestone: any) => addDuration(
        dueDate,
        Number(milestone.timeFrame.number),
        milestone.timeFrame.period,
      ),
      new Date(start),
    );
  }

  if (Number(job?.jobDuration?.value) > 0 && job?.jobDuration?.unit) {
    return addDuration(new Date(start), Number(job.jobDuration.value), job.jobDuration.unit);
  }

  return validDate(job?.jobSchedule?.endDate) || validDate(job?.endDate);
};

export const resolveJobLifecycleStatus = (job: any, now = new Date()): string => {
  const status = normalizeJobStatus(job?.status) || String(job?.status || '');
  if (status === JobStatusEnum.overdue) return JobStatusEnum.overdue;
  if (status !== JobStatusEnum.active) return status;
  const dueDate = calculateJobDueDate(job);
  return dueDate && dueDate.getTime() < now.getTime() ? JobStatusEnum.overdue : JobStatusEnum.active;
};

/** Applies every invariant required when an application becomes the assignee. */
export const activateAcceptedApplication = (job: any, project: any, acceptedAt = new Date()) => {
  const effectiveAcceptedAt = validDate(project?.acceptedAt) || acceptedAt;
  project.status = ProjectStatusEnum.accepted;
  project.acceptedAt = effectiveAcceptedAt;
  job.status = JobStatusEnum.active;
  job.acceptedApplicationId = project._id;
  job.acceptedAt = effectiveAcceptedAt;
  if (!job.startDate) job.startDate = effectiveAcceptedAt;
  const firstOpenMilestone = (job.milestones || []).find(
    (milestone: any) => milestone.status === MilestoneEnum.pending,
  );
  if (firstOpenMilestone) firstOpenMilestone.status = MilestoneEnum.active;
  return { job, project };
};

export const areAllMilestonesCompletedAndPaid = (milestones: any[] = []) =>
  milestones.length > 0 && milestones.every(
    milestone => milestone.status === MilestoneEnum.completed
      && milestone.paymentStatus === MilestonePaymentStatus.paid,
  );

export const jobDisputeSummary = (milestones: any[] = []) => {
  const disputed = milestones.filter((milestone: any) => Boolean(milestone.invoice?.disputeTicketId));
  const unresolved = disputed.filter((milestone: any) => milestone.invoice?.disputeStatus === "open");
  return {
    hasDispute: disputed.length > 0,
    hasUnresolvedDispute: unresolved.length > 0,
    disputeCount: disputed.length,
    unresolvedCount: unresolved.length,
    disputedMilestoneIds: disputed.map((milestone: any) => String(milestone._id)),
    unresolvedMilestoneIds: unresolved.map((milestone: any) => String(milestone._id)),
    canCloseContract: unresolved.length === 0 && areAllMilestonesCompletedAndPaid(milestones),
  };
};

export const hasUnresolvedMilestoneDispute = (milestones: any[] = []) =>
  jobDisputeSummary(milestones).hasUnresolvedDispute;

export const jobContractClosureSummary = (job: any, viewerUserId?: string | null) => {
  const milestones = Array.isArray(job?.milestones) ? job.milestones : [];
  const hasMilestones = milestones.length > 0;
  const allMilestonesCompleted = hasMilestones && milestones.every(
    (milestone: any) => milestone.status === MilestoneEnum.completed,
  );
  const allMilestonesPaid = hasMilestones && milestones.every(
    (milestone: any) => milestone.paymentStatus === MilestonePaymentStatus.paid,
  );
  const hasUnresolvedDispute = hasUnresolvedMilestoneDispute(milestones);
  const ownerId = String(job?.userId?._id || job?.userId || "");
  const isJobOwner = Boolean(viewerUserId) && ownerId === String(viewerUserId);
  const isAlreadyClosed = Boolean(job?.isClosed);
  const blockingReasons: Array<{ code: string; message: string }> = [];

  if (!isJobOwner) {
    blockingReasons.push({ code: "not_job_owner", message: "Only the job owner can close this contract." });
  }
  if (isAlreadyClosed) {
    blockingReasons.push({ code: "already_closed", message: "This contract is already closed." });
  }
  if (!hasMilestones) {
    blockingReasons.push({ code: "no_milestones", message: "The contract must have at least one milestone." });
  } else {
    if (!allMilestonesCompleted) {
      blockingReasons.push({ code: "milestones_incomplete", message: "All milestones must be completed." });
    }
    if (!allMilestonesPaid) {
      blockingReasons.push({ code: "milestones_unpaid", message: "All milestones must be paid." });
    }
  }
  if (hasUnresolvedDispute) {
    blockingReasons.push({ code: "unresolved_dispute", message: "All milestone disputes must be resolved." });
  }

  return {
    canClose: blockingReasons.length === 0,
    isJobOwner,
    isAlreadyClosed,
    hasMilestones,
    allMilestonesCompleted,
    allMilestonesPaid,
    hasUnresolvedDispute,
    blockingReasons,
  };
};

export const raiseMilestoneInvoice = (
  invoice: any,
  issuedAt = new Date(),
  invoiceId: any = new Types.ObjectId(),
) => {
  if (!invoice.invoiceId) invoice.invoiceId = invoiceId;
  if (!invoice.issuedAt) invoice.issuedAt = issuedAt;
  invoice.invoiceRaised = true;
  invoice.reviewStatus = 'pending';
  return invoice;
};

export const rejectCompletedMilestone = (
  milestone: any,
  reason: string,
  rejectedAt = new Date(),
) => {
  milestone.status = MilestoneEnum.active;
  milestone.invoice.reviewStatus = 'rejected';
  milestone.invoice.rejectedAt = rejectedAt;
  milestone.invoice.rejectionReason = reason;
  return milestone;
};

export const serializeMilestoneWithInvoiceDate = (milestone: any) => {
  const plain = typeof milestone?.toObject === 'function' ? milestone.toObject() : { ...milestone };
  plain.invoice = {
    ...(plain.invoice || {}),
    invoiceId: plain.invoice?.invoiceId ?? null,
    issuedAt: plain.invoice?.issuedAt ?? null,
  };
  return plain;
};

export const attachMilestonePaymentReferences = (milestones: any[], transactions: any[]) => {
  const latestByMilestone = new Map<string, any>();
  for (const transaction of transactions) {
    const milestoneId = String(transaction.milestoneId || "");
    if (milestoneId && !latestByMilestone.has(milestoneId)) latestByMilestone.set(milestoneId, transaction);
  }

  return milestones.map((milestone: any) => {
    const payment = latestByMilestone.get(String(milestone._id || ""));
    if (!payment?.reference) return milestone;
    return {
      ...milestone,
      paymentInfo: {
        ...(milestone.paymentInfo || {}),
        referenceId: payment.reference,
      },
    };
  });
};

export const milestonePaymentBreakdown = (milestone: any, includeAdditionalAmount = false) => {
  const originalAmount = Number(milestone?.amount || 0);
  const requestedAdditionalAmount = Math.max(0, Number(milestone?.invoice?.additionalAmount || 0));
  const additionalAmount = includeAdditionalAmount ? requestedAdditionalAmount : 0;
  return {
    originalAmount,
    requestedAdditionalAmount,
    additionalAmount,
    includesAdditionalAmount: includeAdditionalAmount && requestedAdditionalAmount > 0,
    totalAmount: originalAmount + additionalAmount,
  };
};

// Display status depends on who is viewing the job:
// - applicant (non-owner) sees their own application's lens. Once accepted,
//   the job itself is active; the applicationStatus remains accepted.
// - creator (owner) sees the job lens: listed (no active applications) or in review.
export const resolveJobDisplayStatus = (job: any, viewerUserId?: string | null) => {
  const status = job?.status;
  const applications: any[] = Array.isArray(job?.applications) ? job.applications : [];
  const valueId = (value: any) => String(value?._id ?? value ?? '');
  const hasActiveApplication = applications.some((app: any) => {
    const appStatus = typeof app === 'string' ? null : String((app as any)?.status || '').toLowerCase();
    return appStatus !== null && appStatus !== ProjectStatusEnum.rejected && appStatus !== 'cancelled';
  });

  const isOwner = !!viewerUserId && valueId(job?.userId) === String(viewerUserId);
  if (isOwner) {
    if (status === JobStatusEnum.pending) return JobStatusEnum.listed;
    if ((status === JobStatusEnum.listed || status === JobStatusEnum.pending) && hasActiveApplication) {
      return JobStatusEnum.in_review;
    }
    return status;
  }

  const mine = viewerUserId
    ? applications.find((app: any) => typeof app !== 'string' && valueId((app as any)?.user) === String(viewerUserId))
    : undefined;
  const myStatus = mine ? String((mine as any)?.status || '').toLowerCase() : null;
  if (myStatus === ProjectStatusEnum.rejected || myStatus === 'rejected') return ProjectStatusEnum.rejected;
  if (myStatus === ProjectStatusEnum.accepted || myStatus === 'accepted') {
    return [JobStatusEnum.active, JobStatusEnum.paused, JobStatusEnum.complete].includes(status)
      ? status
      : JobStatusEnum.active;
  }
  if (myStatus === ProjectStatusEnum.applied || myStatus === 'pending') return ProjectStatusEnum.applied;
  if (myStatus) return myStatus;
  // Legacy records may have persisted `in review`. For everyone except the
  // owner and an applicant viewing their own application, the job is listed.
  if (status === JobStatusEnum.pending || status === JobStatusEnum.in_review) {
    return JobStatusEnum.listed;
  }
  return status;
};

export const withJobDisplayStatus = (job: any, viewerUserId?: string | null) => {
  if (!job || typeof job !== 'object') return job;
  const plain = typeof (job as any).toObject === 'function' ? (job as any).toObject() : { ...job };
  plain.status = resolveJobDisplayStatus(plain, viewerUserId);
  // Keep legacy `pending` readable for old clients while exposing the canonical value.
  if (plain.status === JobStatusEnum.listed) {
    (plain as any).legacyStatus = 'pending';
  }
  const contractClosure = jobContractClosureSummary(plain, viewerUserId);
  plain.contractClosure = contractClosure;
  plain.disputeSummary = {
    ...jobDisputeSummary(plain.milestones || []),
    canCloseContract: contractClosure.canClose,
  };
  plain.milestones = (plain.milestones || []).map((milestone: any) => ({
    ...milestone,
    hasDispute: Boolean(milestone.invoice?.disputeTicketId),
    hasUnresolvedDispute: milestone.invoice?.disputeStatus === "open",
  }));
  return plain;
};

export const withJobsDisplayStatus = (jobs: any[], viewerUserId?: string | null) =>
  jobs.map((job) => withJobDisplayStatus(job, viewerUserId));

export const buildListedLifecycleScope = () => ({
  status: { $in: [JobStatusEnum.listed, JobStatusEnum.pending, JobStatusEnum.in_review] },
});

const withJobAttention = async (jobs: any[], userId?: string | null) => {
  const plainJobs = jobs.map(job => typeof job?.toObject === 'function' ? job.toObject() : { ...job });
  if (!userId) {
    return plainJobs.map(job => ({ ...job, attention: jobAttentionService.emptyAttentionSummary() }));
  }
  const respondedApplicationIds = plainJobs.flatMap(job => {
    const isOwner = String((job.userId as any)?._id || job.userId || '') === String(userId);
    if (!isOwner || !Array.isArray(job.applications)) return [];
    return job.applications
      .filter(jobAttentionService.ownerHasRespondedToApplication)
      .map((application: any) => String(application?._id || ''))
      .filter(Boolean);
  });
  await jobAttentionService.resolveRespondedApplicationAttention(userId, respondedApplicationIds);
  const summaries = await jobAttentionService.getJobAttentionSummaries(
    userId,
    plainJobs.map(job => String(job._id)),
  );
  return plainJobs.map(job => ({
    ...job,
    ...(() => {
      const application = Array.isArray(job.applications)
        ? job.applications.find((item: any) => String(item?.user?._id || item?.user || '') === String(userId))
        : undefined;
      return application ? { applicationId: application._id, applicationStatus: application.status } : {};
    })(),
    attention: (() => {
      const summary = summaries.get(String(job._id)) || jobAttentionService.emptyAttentionSummary();
      const isOwner = String((job.userId as any)?._id || job.userId || '') === String(userId);
      const applications = Array.isArray(job.applications) ? job.applications : [];
      const allApplicationsAnswered = applications.length > 0
        && applications.every(jobAttentionService.ownerHasRespondedToApplication);
      return isOwner && allApplicationsAnswered
        ? jobAttentionService.emptyAttentionSummary()
        : summary;
    })(),
  }));
};

const withApplicationAttention = async (jobs: any[], userId: string) => {
  const contexts = jobs.map(job => {
    const plain = typeof job?.toObject === 'function' ? job.toObject() : { ...job };
    const applications = Array.isArray(plain.applications) ? plain.applications : [];
    const application = applications.find((item: any) => String(item?.user?._id || item?.user || '') === String(userId));
    return { plain, application };
  });
  const applicationIds = contexts.map(({ application }) => String(application?._id || '')).filter(Boolean);
  const summaries = await jobAttentionService.getApplicationAttentionSummaries(userId, applicationIds);
  return contexts.map(({ plain, application }) => ({
    ...plain,
    applicationId: application?._id || null,
    applicationStatus: application?.status || null,
    attention: application
      ? summaries.get(String(application._id)) || jobAttentionService.emptyAttentionSummary()
      : jobAttentionService.emptyAttentionSummary(),
  }));
};

export const createJob = async (data:  any) =>{
    if (!data.status) data.status = JobStatusEnum.listed;
    else if (String(data.status).toLowerCase() === 'pending') data.status = JobStatusEnum.listed;
    return await Jobs.create(data);
};

// Builds userId -> { averageRating, totalReviews } from each poster's Business profile
// (a job poster may also run a Business; posters without one simply get 0/0).
const buildPosterRatingMap = async (userIds: string[]) => {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return {};

  const businesses = await Business.find({ userId: { $in: uniqueIds } })
    .select('userId reviews')
    .populate('reviews', 'rating');

  const map: Record<string, { averageRating: number; totalReviews: number }> = {};
  for (const business of businesses) {
    const reviews = (business.reviews as any[]) || [];
    const totalReviews = reviews.length;
    const averageRating = totalReviews > 0
      ? reviews.reduce((sum: number, review: any) => sum + review.rating, 0) / totalReviews
      : 0;
    map[String(business.userId)] = {
      averageRating: parseFloat(averageRating.toFixed(2)),
      totalReviews,
    };
  }
  return map;
};

export const fetchAllUserJobs = async (
  userId: string,
  page: number,
  limit: number,
  search: string | null = null,
  filters: { title?: string, location?: string, category?: string, service?: string } = {}
) => {
  const skip = (page - 1) * limit;

  const userProjects = await Project.find({ user: userId }).select('job');
  const appliedJobIds = userProjects.map((project) => project.job);
  const relationshipScope = {
    $or: [
      { userId },
      { _id: { $in: appliedJobIds } },
    ],
  };
  const listedLifecycleScope = buildListedLifecycleScope();
  const searchCriteria: any = { $and: [relationshipScope, listedLifecycleScope] };

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    const jobSchemaPaths = Jobs.schema.paths;
    const stringFields = Object.keys(jobSchemaPaths).filter(
      (field) => jobSchemaPaths[field].instance === 'String'
    );

    searchCriteria.$and.push({
      $or: stringFields.map((field) => ({ [field]: { $regex: searchRegex } })),
    });
  } else {
    if (filters.title) searchCriteria.title = { $regex: new RegExp(filters.title, 'i') };
    if (filters.location) searchCriteria.location = { $regex: new RegExp(filters.location, 'i') };
    if (filters.category) searchCriteria.category = { $regex: new RegExp(filters.category, 'i') };
    if (filters.service) searchCriteria.service = { $regex: new RegExp(filters.service, 'i') };
  }
  const jobs = await Jobs.find(searchCriteria)
    .populate('applications', 'status user counterOffers.madeByRole')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);
  const totalJobs = await Jobs.countDocuments(searchCriteria);

  const displayJobs = withJobsDisplayStatus(jobs, userId);
  const jobsWithAttention = await withJobAttention(displayJobs, userId);
  return {
    jobs: jobsWithAttention,
    totalPages: Math.ceil(totalJobs / limit),
    currentPage: page,
    totalJobs,
  };
};

  
export const fetchAllJobs = async (
  page: number,
  limit: number,
  userId: string | null,
  search: string | null,
  filters: {
    title?: string,
    location?: string,
    category?: string,
    service?: string,
    description?: string,
    categories?: string[],
    locations?: string[],
    minBudget?: number,
    maxBudget?: number,
    jobUrgency?: string,
    experienceLevel?: string[],
    minRating?: number,
  } = {}
) => {
  const skip = (page - 1) * limit;

  const searchCriteria: any = {
    type: { $ne: JobType.direct },
    status: { $in: [JobStatusEnum.listed, JobStatusEnum.in_review, JobStatusEnum.pending as any, "pending"] },
    isListed: true,
  };

  if (!search) {
    if (filters.title) searchCriteria.title = { $regex: new RegExp(filters.title, 'i') };
    if (filters.location) searchCriteria.location = { $regex: new RegExp(filters.location, 'i') };
    if (filters.category) searchCriteria.category = { $regex: new RegExp(filters.category, 'i') };
    if (filters.service) searchCriteria.service = { $regex: new RegExp(filters.service, 'i') };
    if (filters.description) searchCriteria.description = { $regex: new RegExp(filters.description, 'i') };
  }

  // JOB CATEGORY filter (multi-select)
  if (filters.categories && filters.categories.length > 0) {
    const categoryRegexes = filters.categories.map((c) => new RegExp(`^${c}$`, 'i'));
    searchCriteria.$and = (searchCriteria.$and || []).concat([
      { $or: [{ jobCategory: { $in: categoryRegexes } }, { category: { $in: categoryRegexes } }] },
    ]);
  }

  // JOB LOCATION filter (multi-select) - location is Mixed: legacy string or {address,lat,lng}
  if (filters.locations && filters.locations.length > 0) {
    const locationRegexes = filters.locations.map((l) => new RegExp(l, 'i'));
    searchCriteria.$and = (searchCriteria.$and || []).concat([
      { $or: [{ location: { $in: locationRegexes } }, { 'location.address': { $in: locationRegexes } }] },
    ]);
  }

  // PAYMENT (budget) min/max filter - amount lives on different fields depending on jobUrgency
  if (filters.minBudget !== undefined || filters.maxBudget !== undefined) {
    const range: any = {};
    if (filters.minBudget !== undefined) range.$gte = filters.minBudget;
    if (filters.maxBudget !== undefined) range.$lte = filters.maxBudget;

    searchCriteria.$and = (searchCriteria.$and || []).concat([
      {
        $or: [
          { budget: range },
          { 'totalBudget.amount': range },
          { 'estimatedBudget.amount': range },
          { 'recurringBudget.amount': range },
        ],
      },
    ]);
  }

  // NOTICE PERIOD filter (maps to jobUrgency: right_now/in_future/regularly)
  if (filters.jobUrgency) {
    searchCriteria.jobUrgency = filters.jobUrgency;
  }

  // EXPERIENCE LEVEL filter (multi-select)
  if (filters.experienceLevel && filters.experienceLevel.length > 0) {
    searchCriteria.experienceLevel = { $in: filters.experienceLevel };
  }

  if (userId) {
    const user = await userService.fetchUserMutedJobs(userId);
    if (user && user.mutedJobs && user.mutedJobs.length > 0) {
      searchCriteria._id = { $nin: user.mutedJobs };
    }
  }

  let jobsQuery;
  let totalJobs;
  if (search) {
    const words = search.trim().split(/\s+/);
    const regexList = words.map((word) => new RegExp(word, 'i'));

      const orConditions: any[] = [];

    const jobFields = ['title', 'location', 'category', 'service', 'description'];

    regexList.forEach((regex) => {
      jobFields.forEach((field) => {
        orConditions.push({ [field]: { $regex: regex } });
      });

      orConditions.push({ 'userId.userName': { $regex: regex } });
      orConditions.push({ 'userId.fullName': { $regex: regex } });
    });

    jobsQuery = await Jobs.find({
      ...searchCriteria,
      $or: orConditions,
    })
      .populate({
        path: 'userId',
        select: 'userName fullName profileImage level uniqueId',
      })
      .populate('applications', 'status user')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
      totalJobs = await Jobs.countDocuments({...searchCriteria,
     $or: orConditions,
});
  } else {
    jobsQuery = await Jobs.find(searchCriteria)
      .populate('userId', 'userName fullName profileImage level uniqueId')
      .populate('applications', 'status user')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    totalJobs = await Jobs.countDocuments(searchCriteria);
  }

  const jobs =  jobsQuery;

  let likedJobIds: string[] = [];
  if (userId) {
    const likedJobs = await JobLike.find({ user: userId }).select('job').lean();
    likedJobIds = likedJobs.map((like) => like.job.toString());
  }

  const posterRatingMap = await buildPosterRatingMap(
    jobs.map((job) => String((job.userId as any)?._id ?? job.userId))
  );

  let jobsWithLikeStatus = jobs.map((job) => {
    const posterId = String((job.userId as any)?._id ?? job.userId);
    return withJobDisplayStatus({
      ...job.toObject(),
      liked: userId ? likedJobIds.includes(job._id.toString()) : false,
      applicantsCount: job.applications?.length ?? 0,
      milestonesCount: job.milestones?.length ?? 0,
      posterRating: posterRatingMap[posterId] ?? { averageRating: 0, totalReviews: 0 },
    }, userId);
  });

  // EMPLOYER (poster) RATING filter - applied post-fetch since rating is computed from Business.reviews
  if (filters.minRating !== undefined) {
    jobsWithLikeStatus = jobsWithLikeStatus.filter(
      (job) => job.posterRating.averageRating >= filters.minRating!
    );
  }

  jobsWithLikeStatus = await withJobAttention(jobsWithLikeStatus, userId);

  return {
    jobs: jobsWithLikeStatus,
    totalPages: Math.ceil(totalJobs / limit),
    currentPage: page,
    totalJobs,
  };
};

  
  
  

export const fetchJobById = async (jobId: string)=>{
  return await Jobs.findById(jobId);
  
};

export const fetchJobByIdWithUserId = async (jobId: string)=>{
  return await Jobs.findById(jobId)
  .populate({
    path: 'acceptedApplicationId',
    populate: {path: 'user', select: '_id'}
  });
  
};


export const fetchJobByIdWithDetails = async (
  jobId: string,
  reviewsPage = 1,
  reviewsLimit = 5,
  viewerUserId?: string,
) => {
  const job = await Jobs.findById(jobId)
    .populate('userId', 'firstName lastName fullName userName email location level displayImage profileImage uniqueId')
    .populate({
      path: 'applications',
      select: '_id user status',
    });

  if (!job) throw new NotFoundError("Job not found!");

  const viewerId = viewerUserId ? String(viewerUserId) : "";
  const jobOwnerName = resolveJobOwnerName(job.userId);
  const ownerId = String((job.userId as any)?._id ?? job.userId);
  const acceptedProject: any = job.acceptedApplicationId
    ? await Project.findById(job.acceptedApplicationId).select("user").lean()
    : null;
  const acceptedArtisanId = String(acceptedProject?.user?._id ?? acceptedProject?.user ?? "");
  const isAcceptedArtisan = Boolean(viewerId && acceptedArtisanId && viewerId === acceptedArtisanId);
  const ownerReview: any = isAcceptedArtisan
    ? await reviewService.findJobOwnerReview(String(job._id), viewerId, ownerId)
    : null;
  const hasReviewedJobOwner = Boolean(ownerReview);

  const creatorId = job.userId;
  const totalJobsPosted = await Jobs.countDocuments({ userId: creatorId });
  const totalArtisansHired = await Project.countDocuments({
    creator: creatorId,
    status: 'accepted',
  });
  const applicantsCount = job.applications?.length ?? 0;

  // Poster's Business profile (if any) drives the rating/reviews shown on the job detail page.
  const posterBusiness = await Business.findOne({ userId: (creatorId as any)?._id ?? creatorId }).select('_id');
  const reviewsSummary = posterBusiness
    ? await reviewService.fetchReviewsForBusiness(String(posterBusiness._id), reviewsPage, reviewsLimit)
    : { averageRating: 0, numberOfRatings: 0, ratingDistribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, reviews: [] };

  let milestones = [];
  let jobDueDate = null;

  if (job.startDate && (job.status === 'active' || job.status === 'paused')) {
    let cumulativeDays = 0;

    for (const milestone of job.milestones) {
      if (milestone.timeFrame.period === 'days') {
        cumulativeDays += parseInt(milestone.timeFrame.number, 10);
      }
    }

    jobDueDate = add(job.startDate, { days: cumulativeDays });
    milestones = job.milestones.map((milestone: any) => ({
      ...serializeMilestoneWithInvoiceDate(milestone),
      dueDate: add(job.startDate!, { days: cumulativeDays }),
    }));
  } else {
    milestones = job.milestones.map(serializeMilestoneWithInvoiceDate);
  }

  const cardPayments = await Transaction.find({
    jobId: job._id,
    milestoneId: { $in: milestones.map((milestone: any) => milestone._id) },
    serviceType: ServiceEnum.job,
    paymentMethod: PaymentMethodEnum.card,
    reference: { $exists: true, $ne: null },
    status: { $in: [TransactionEnum.pending, TransactionEnum.processing, TransactionEnum.completed] },
  }).select("milestoneId reference createdAt").sort({ createdAt: -1 }).lean();
  milestones = attachMilestonePaymentReferences(milestones, cardPayments);
  milestones = milestones.map((milestone: any) => ({
    ...milestone,
    hasDispute: Boolean(milestone.invoice?.disputeTicketId),
    hasUnresolvedDispute: milestone.invoice?.disputeStatus === "open",
  }));

  const displayJob = withJobDisplayStatus(job, viewerUserId);
  const [jobWithAttention] = await withJobAttention([displayJob], viewerUserId);
  const publicJob = {
    ...jobWithAttention,
    jobOwnerName,
    jobOwner: jobWithAttention.userId && typeof jobWithAttention.userId === "object"
      ? {
          id: (jobWithAttention.userId as any)._id,
          name: jobOwnerName,
          firstName: (jobWithAttention.userId as any).firstName ?? null,
          lastName: (jobWithAttention.userId as any).lastName ?? null,
          displayImage: (jobWithAttention.userId as any).displayImage
            ?? (jobWithAttention.userId as any).profileImage
            ?? null,
        }
      : { id: jobWithAttention.userId, name: jobOwnerName },
    userId: jobWithAttention.userId && typeof jobWithAttention.userId === "object"
      ? {
          ...jobWithAttention.userId,
          fullName: jobOwnerName,
        }
      : jobWithAttention.userId,
    applicationId: jobWithAttention.applicationId ?? null,
    dueDate: jobDueDate,
    milestones,
    applicantsCount,
    milestonesCount: milestones.length,
    hasReviewedJobOwner,
    canReviewJobOwner: isAcceptedArtisan && Boolean(job.isClosed) && !hasReviewedJobOwner,
    jobOwnerReview: {
      eligible: isAcceptedArtisan,
      hasReviewed: hasReviewedJobOwner,
      canReview: isAcceptedArtisan && Boolean(job.isClosed) && !hasReviewedJobOwner,
      reviewId: ownerReview?._id ?? null,
      reviewedAt: ownerReview?.createdAt ?? null,
    },
  };
  delete publicJob.applications;

  return {
    job: publicJob,
    totalJobsPosted,
    totalArtisansHired,
    reviews: reviewsSummary,
  };
};

export const ifLikedJob = async (jobId: string, userId: string)=>{
    return await JobLike.findOne({ job: jobId, user: userId });
};

export const createJobLike = async (data: any) =>{
    return await JobLike.create(data);
};


export const fetchLikedJobs = async (userId: string, page: number, limit: number) => {
    const skip = (page - 1) * limit;
  
    
    const likedJobs = await JobLike.find({ user: userId }).select('job').lean();
    const likedJobIds = likedJobs.map((like) => like.job);
  

    const jobs = await Jobs.find({ _id: { $in: likedJobIds } })
      .populate('applications', 'status user')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
  
    const totalLikedJobs = likedJobIds.length;
  
    return {
      jobs: withJobsDisplayStatus(jobs, userId),
      totalPages: Math.ceil(totalLikedJobs / limit),
      currentPage: page,
      totalLikedJobs,
    };
  };
  
  export const unlikeJob = async (jobId: string, userId: string ) =>{
    
   return await JobLike.findOneAndDelete({user: userId, job: jobId});
  };
  export const deleteJobApplication = async (jobId: string, projectId: string ) =>{
    
    return  await Jobs.updateOne(
      { _id: jobId }, 
      { $pull: { applications: projectId } }
    );
   };
  
   export const deleteJobById = async (jobId: string, userId: string ) =>{
    const deletedJob = await Jobs.findOneAndDelete({userId: userId, _id: jobId});
    if (deletedJob) {
      // Remove any applications/projects linked to this job so they don't become orphans
      await Project.deleteMany({ job: jobId });
    }
    return deletedJob;
   };
   
/**
 * Fetch the applicants (Projects) received on the logged-in user's jobs.
 * `creator` is the job poster; `user` is the applicant.
 */
export const fetchJobApplicants = async (
  userId: string,
  jobId?: string,
  status?: string,
  page: number = 1,
  limit: number = 10
) => {
  const skip = (page - 1) * limit;

  const query: any = { creator: userId };

  if (jobId) query.job = jobId;
  if (status) {
    const sn = String(status).toLowerCase().trim();
    if (sn === "pending") query.status = ProjectStatusEnum.applied;
    else if (sn === "applied") query.status = { $in: [ProjectStatusEnum.applied, "pending"] };
    else if (sn === "in review" || sn === "in_review") query.status = { $in: [ProjectStatusEnum.applied, ProjectStatusEnum.in_review, "pending"] };
    else query.status = status;
  }

  const applicants = await Project.find(query)
    .populate('user', 'firstName lastName userName email displayImage level uniqueId')
    .populate({
      path: 'job',
      select: 'title type status jobCategory service userId applications',
      populate: { path: 'applications', select: 'status user' },
    })
    .sort({ appliedAt: -1 })
    .skip(skip)
    .limit(Number(limit));

  const total = await Project.countDocuments(query);

  const businessIds = [...new Set(
    applicants
      .map((application: any) => application.businessId)
      .filter(Boolean)
      .map((businessId: any) => String(businessId))
  )];
  const businesses = businessIds.length
    ? await Business.find({ _id: { $in: businessIds } })
      .select('_id businessName services renderedServices yearFounded businessAddress businessCity businessState businessCountry address city state country reviews')
      .populate('reviews', 'rating')
      .lean()
    : [];
  const completedJobCounts = businessIds.length
    ? await Project.aggregate([
      { $match: { businessId: { $in: businessIds.map(id => new Types.ObjectId(id)) }, status: ProjectStatusEnum.completed } },
      { $group: { _id: '$businessId', count: { $sum: 1 } } },
    ])
    : [];
  const completedJobsByBusiness = new Map(
    completedJobCounts.map((entry: any) => [String(entry._id), entry.count])
  );
  const businessDetailsById = new Map(
    businesses.map((business: any) => {
      const reviews = Array.isArray(business.reviews) ? business.reviews : [];
      const totalReviews = reviews.length;
      const averageRating = totalReviews
        ? reviews.reduce((sum: number, review: any) => sum + Number(review.rating || 0), 0) / totalReviews
        : 0;
      const foundedYear = Number.parseInt(String(business.yearFounded || ''), 10);
      const currentYear = new Date().getFullYear();
      const yearsOfExperience = Number.isInteger(foundedYear) && foundedYear > 0 && foundedYear <= currentYear
        ? currentYear - foundedYear
        : null;
      const address = business.businessAddress || business.address || null;
      const city = business.businessCity || business.city || null;
      const state = business.businessState || business.state || null;
      const country = business.businessCountry || business.country || null;

      return [String(business._id), {
        businessId: String(business._id),
        businessName: business.businessName || null,
        businessLocation: {
          address,
          city,
          state,
          country,
          formatted: [address, city, state, country].filter(Boolean).join(', '),
        },
        mainService: business.services?.[0] || business.renderedServices?.[0]?.name || null,
        yearsOfExperience,
        completedJobs: completedJobsByBusiness.get(String(business._id)) ?? 0,
        averageRating: Number(averageRating.toFixed(2)),
        totalReviews,
      }];
    })
  );

  const applicantAttention = await jobAttentionService.getApplicationAttentionSummaries(
    userId,
    applicants.map((application: any) => String(application._id)),
  );

  return {
    total,
    page: Number(page),
    limit: Number(limit),
    applicants: applicants.map((application: any) => {
      const plain = application.toObject();
      plain.attention = jobAttentionService.ownerHasRespondedToApplication(plain)
        ? jobAttentionService.emptyAttentionSummary()
        : applicantAttention.get(String(plain._id)) || jobAttentionService.emptyAttentionSummary();
      const businessDetails: any = businessDetailsById.get(String(plain.businessId));
      const levelMap: Record<string, string> = {
        one: 'apprentice',
        two: 'junior',
        three: 'intermediate',
        four: 'senior',
      };
      plain.businessName = businessDetails?.businessName ?? null;
      plain.businessLocation = businessDetails?.businessLocation ?? null;
      plain.mainService = businessDetails?.mainService ?? null;
      plain.experienceLevel = plain.user?.level ? levelMap[plain.user.level] || plain.user.level : null;
      plain.yearsOfExperience = businessDetails?.yearsOfExperience ?? null;
      plain.completedJobs = businessDetails?.completedJobs ?? 0;
      plain.averageRating = businessDetails?.averageRating ?? 0;
      plain.totalReviews = businessDetails?.totalReviews ?? 0;
      plain.businessReviewCount = plain.totalReviews;
      const counterOffers = Array.isArray(plain.counterOffers) ? plain.counterOffers : [];
      const jobOwnerCounters = counterOffers.filter((offer: any) => offer.madeByRole === 'job_owner').length;
      const applicantCounters = counterOffers.filter((offer: any) => offer.madeByRole === 'applicant').length;
      plain.counterOfferSummary = {
        maxPerParty: 2,
        jobOwnerUsed: jobOwnerCounters,
        applicantUsed: applicantCounters,
        jobOwnerRemaining: Math.max(0, 2 - jobOwnerCounters),
        applicantRemaining: Math.max(0, 2 - applicantCounters),
      };
      if (plain.user) {
        const applicantName = [plain.user.firstName, plain.user.lastName]
          .filter(Boolean)
          .join(' ')
          .trim() || plain.user.userName || '';

        plain.applicantName = applicantName;
        plain.user.fullName = applicantName;
        plain.user.profileImage = plain.user.displayImage;
      }
      if (plain.job) plain.job = withJobDisplayStatus(plain.job, userId);
      return plain;
    }),
  };
};

/**
 * List (true) or delist (false) a job owned by the given user.
 * Returns null if no such job exists.
 */
export const setJobListing = async (jobId: string, userId: string, isListed: boolean) => {
  const job = await Jobs.findOne({ _id: jobId, userId });
  if (!job) return null;
  job.isListed = isListed;
  await job.save();
  return job;
};
export const fetchJobByUserIdAndStatus = async (
  userId: string,
  status: JobStatusEnum | JobStatusEnum[]
) => {
  const query: any = { userId };

  if (Array.isArray(status)) {
    query.status = { $in: status }; 
  } else {
    query.status = status;
  }

  return await Jobs.find(query);
};
export const fetchUserJobApplications = async (
  userId: string,
  skip: number,
  limit: number,
  status: any,
  page: number,
  search: string | null = null,
  filters: { title?: string, location?: string, category?: string, service?: string } = {}
) => {
  const myProjects = await Project.find({ user: userId }).select('_id status');
  const projectIds = myProjects.map((project) => project._id);
  const acceptedProjectIds = myProjects
    .filter(project => [ProjectStatusEnum.accepted, ProjectStatusEnum.completed].includes(project.status as ProjectStatusEnum))
    .map(project => project._id);

  let query: any = { applications: { $in: projectIds } };

  if (status) {
    const sl = String(status).toLowerCase().trim();
    if (sl === "applied" || sl === "pending") {
      const myIds = myProjects.filter((pr) => String(pr.status).toLowerCase() === "applied" || String(pr.status).toLowerCase() === "pending").map((pr) => pr._id);
      query = { applications: { $in: myIds } };
    } else if (sl === "rejected") {
      const myIds = myProjects.filter((pr) => String(pr.status).toLowerCase() === "rejected").map((pr) => pr._id);
      query = { applications: { $in: myIds } };
    } else if (sl === "accepted") {
      const myIds = myProjects.filter((pr) => String(pr.status).toLowerCase() === "accepted").map((pr) => pr._id);
      query = { applications: { $in: myIds } };
    } else query.status = status;
    if (status === JobStatusEnum.active || status === 'overdue') {
      query = {
        $or: [
          { acceptedApplicationId: { $in: projectIds } },
          { applications: { $in: acceptedProjectIds } },
        ],
        status: JobStatusEnum.active,
      };
    }
  }

  if (search) {
    const searchRegex = new RegExp(search, 'i');
    const jobSchemaPaths = Jobs.schema.paths;
    const stringFields = Object.keys(jobSchemaPaths).filter(
      (field) => jobSchemaPaths[field].instance === 'String'
    );

    query.$or = stringFields.map((field) => ({ [field]: { $regex: searchRegex } }));
  } else {
    if (filters.title) query.title = { $regex: new RegExp(filters.title, 'i') };
    if (filters.location) query.location = { $regex: new RegExp(filters.location, 'i') };
    if (filters.category) query.category = { $regex: new RegExp(filters.category, 'i') };
    if (filters.service) query.service = { $regex: new RegExp(filters.service, 'i') };
  }

  const userApplications = await Jobs.find(query)
    .populate('applications', 'title description status user')
    .sort({ createdAt: -1 });

  const applicationsWithDueDates = await Promise.all(
    userApplications.map(async (job) => {
      if (job.status !== JobStatusEnum.active && job.status !== JobStatusEnum.paused) {
        return job.toObject();
      }

      const totalMilestones = job.milestones.length;
      const completedMilestones = job.milestones.filter(
        (milestone: any) => milestone.status === MilestoneEnum.completed,
      ).length;
      const milestoneProgress = `${completedMilestones}/${totalMilestones}`;
      const overallDueDate = calculateJobDueDate(job);

      return {
        ...job.toObject(),
        milestoneDueDate: overallDueDate,
        overallDueDate,
        milestoneProgress,
        isOverdue: resolveJobLifecycleStatus(job) === JobStatusEnum.overdue,
      };
    })
  );

  const filteredWithDisplay = applicationsWithDueDates
    .filter((job: any) => {
      if (status === JobStatusEnum.active) return resolveJobLifecycleStatus(job) === JobStatusEnum.active;
      if (status === 'overdue') return resolveJobLifecycleStatus(job) === JobStatusEnum.overdue;
      return true;
    })
    .map((job: any) => withJobDisplayStatus(job, userId));

  const totalApplications = filteredWithDisplay.length;

  const paginatedApplications = await withApplicationAttention(
    filteredWithDisplay.slice(skip, skip + limit),
    userId,
  );

  return {
    total: totalApplications,
    page,
    limit,
    applications: paginatedApplications,
  };
};

  
  export const fetchUserApplications = async(userId: string, skip: number, limit: number, status: ProjectStatusEnum, page: number)=>{
  const userProjects = await Project.find({ user: userId ,     
    status: (normalizeProjectStatus(status) || status) as ProjectStatusEnum,
  }).select('_id');
    const projectIds = userProjects.map((project) => project._id);

    const userApplications = await Jobs.find({
      applications:   { $in: projectIds } ,
    })
      .populate('applications', 'title description status user')
      .skip(skip)
      .limit(Number(limit))
      .sort({ createdAt: -1 });

    const totalApplications = await Jobs.countDocuments({
      applications: { $in: projectIds  },
    });
    const _mapStatus = (job: any) => {
      return withJobDisplayStatus(job, userId);
    };
    const _mapped = await withApplicationAttention(userApplications.map(_mapStatus), userId);

    return {
      total: totalApplications,
      page: Number(page),
      limit: Number(limit),
      applications: typeof _mapped !== "undefined" ? _mapped : userApplications,
    };
  }


  export type JobAnalyticsPeriod = {
    period: string;
    totalJobs: number;
    totalActiveJobs: number;
    totalOverdueJobs: number;
    totalPausedJobs: number;
    totalCompletedJobs: number;
    totalPendingJobs: number;
    totalDraftJobs?: number;
    totalListedJobs?: number;
    totalInReviewJobs?: number;
    totalCancelledJobs?: number;
  };

  export type JobAnalyticsRecord = {
    job: any;
    relationship: 'owner' | 'assigned';
    relationshipDate: Date;
  };

  export const summarizeJobAnalyticsPeriod = (
    records: JobAnalyticsRecord[],
    period: string,
    now = new Date(),
  ): JobAnalyticsPeriod => {
    const statuses = records.map(record => resolveJobLifecycleStatus(record.job, now));
    const totalDraftJobs = statuses.filter(status => status === JobStatusEnum.draft).length;
    const totalListedJobs = statuses.filter(status =>
      status === JobStatusEnum.listed || status === JobStatusEnum.pending,
    ).length;
    const totalInReviewJobs = statuses.filter(status => status === JobStatusEnum.in_review).length;
    return {
      period,
      totalJobs: records.length,
      totalActiveJobs: statuses.filter(status => status === JobStatusEnum.active).length,
      totalOverdueJobs: statuses.filter(status => status === JobStatusEnum.overdue).length,
      totalPausedJobs: statuses.filter(status => status === JobStatusEnum.paused).length,
      totalCompletedJobs: statuses.filter(status => status === JobStatusEnum.complete).length,
      totalPendingJobs: totalDraftJobs + totalListedJobs + totalInReviewJobs,
      totalDraftJobs,
      totalListedJobs,
      totalInReviewJobs,
      totalCancelledJobs: statuses.filter(status => status === JobStatusEnum.cancelled).length,
    };
  };

  export const formatJobAnalyticsResponse = (periods: JobAnalyticsPeriod[]) => periods.reduce(
    (response, period) => {
      response.totalJobs += period.totalJobs;
      response.totalActiveJobs += period.totalActiveJobs;
      response.totalOverdueJobs += period.totalOverdueJobs;
      response.totalPausedJobs += period.totalPausedJobs;
      response.totalCompletedJobs += period.totalCompletedJobs;
      response.totalPendingJobs += period.totalPendingJobs;
      response.totalDraftJobs += period.totalDraftJobs || 0;
      response.totalListedJobs += period.totalListedJobs || 0;
      response.totalInReviewJobs += period.totalInReviewJobs || 0;
      response.totalCancelledJobs += period.totalCancelledJobs || 0;
      return response;
    },
    {
      totalJobs: 0,
      totalActiveJobs: 0,
      totalOverdueJobs: 0,
      totalPausedJobs: 0,
      totalCompletedJobs: 0,
      totalPendingJobs: 0,
      totalDraftJobs: 0,
      totalListedJobs: 0,
      totalInReviewJobs: 0,
      totalCancelledJobs: 0,
      periods,
    },
  );

  const resolveAnalyticsRange = (yearInput?: number, monthInput?: number, startDate?: string, endDate?: string) => {
    if (Boolean(startDate) !== Boolean(endDate)) {
      throw new BadRequestError('startDate and endDate must be provided together');
    }
    const year = Number(yearInput || moment.utc().year());
    const month = monthInput === undefined || monthInput === null || String(monthInput) === ''
      ? undefined
      : Number(monthInput);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new BadRequestError('Invalid year');
    if (month !== undefined && (!Number.isInteger(month) || month < 1 || month > 12)) {
      throw new BadRequestError('Month must be between 1 and 12');
    }

    let start: moment.Moment;
    let end: moment.Moment;
    if (startDate && endDate) {
      start = moment.utc(startDate, moment.ISO_8601, true).startOf('day');
      end = moment.utc(endDate, moment.ISO_8601, true).endOf('day');
      if (!start.isValid() || !end.isValid() || end.isBefore(start)) throw new BadRequestError('Invalid date range');
    } else if (month !== undefined) {
      start = moment.utc(`${year}-${String(month).padStart(2, '0')}-01`, 'YYYY-MM-DD', true).startOf('month');
      end = start.clone().endOf('month');
    } else {
      start = moment.utc(`${year}-01-01`, 'YYYY-MM-DD', true).startOf('year');
      end = start.clone().endOf('year');
    }
    if (end.diff(start, 'days') > 366) throw new BadRequestError('Analytics date range cannot exceed 366 days');
    return { start, end, month };
  };

  export const jobAnalytics = async (year?: number, month?: number, startDate?: string, endDate?: string, userId?: string) => {
    if (!userId || !Types.ObjectId.isValid(String(userId))) throw new BadRequestError('Valid user is required');
    const { start, end, month: resolvedMonth } = resolveAnalyticsRange(year, month, startDate, endDate);
    const analyticsUserId = new Types.ObjectId(String(userId));
    const projects = await Project.find({ user: analyticsUserId })
      .select('_id status directJobStatus acceptedAt updatedAt')
      .lean();
    const projectById = new Map(projects.map(project => [String(project._id), project]));
    const projectIds = projects.map(project => project._id);
    const jobs = await Jobs.find({
      $or: [
        { userId: analyticsUserId },
        { acceptedApplicationId: { $in: projectIds } },
        { applications: { $in: projectIds } },
      ],
    }).lean();

    const records: JobAnalyticsRecord[] = (jobs as any[]).flatMap((job: any): JobAnalyticsRecord[] => {
      const isOwner = String(job.userId) === String(analyticsUserId);
      if (isOwner) {
        const relationshipDate = validDate(job.createdAt);
        return relationshipDate ? [{ job, relationship: 'owner' as const, relationshipDate }] : [];
      }

      const applicationIds = [job.acceptedApplicationId, ...(job.applications || [])]
        .filter(Boolean)
        .map((id: any) => String(id));
      const project = applicationIds.map((id: string) => projectById.get(id)).find((candidate: any) => {
        if (!candidate) return false;
        const acceptedStatus = [ProjectStatusEnum.accepted, ProjectStatusEnum.completed].includes(candidate.status);
        const directAccepted = candidate.directJobStatus === ProjectStatusEnum.accepted;
        const acceptedPointer = String(job.acceptedApplicationId || '') === String(candidate._id)
          && [JobStatusEnum.active, JobStatusEnum.paused, JobStatusEnum.complete, JobStatusEnum.overdue].includes(job.status);
        return acceptedStatus || directAccepted || acceptedPointer;
      });
      if (!project) return [];
      const relationshipDate = validDate(project.acceptedAt)
        || validDate(job.acceptedAt)
        || validDate(job.startDate)
        || validDate((project as any).updatedAt)
        || validDate(job.createdAt);
      return relationshipDate ? [{ job, relationship: 'assigned' as const, relationshipDate }] : [];
    }).filter(record =>
      record.relationshipDate.getTime() >= start.valueOf() && record.relationshipDate.getTime() <= end.valueOf(),
    );

    const interval: moment.unitOfTime.StartOf = resolvedMonth ? 'day' : 'month';
    const periods: JobAnalyticsPeriod[] = [];
    for (let cursor = start.clone().startOf(interval); cursor.isSameOrBefore(end); cursor.add(1, interval)) {
      const periodStart = cursor.clone().startOf(interval).valueOf();
      const periodEnd = cursor.clone().endOf(interval).valueOf();
      const periodRecords = records.filter(record => {
        const value = record.relationshipDate.getTime();
        return value >= periodStart && value <= periodEnd;
      });
      periods.push(summarizeJobAnalyticsPeriod(
        periodRecords,
        cursor.format(resolvedMonth ? 'MMM D, YYYY' : 'MMM YYYY'),
      ));
    }

    return {
      ...formatJobAnalyticsResponse(periods),
      scope: {
        ownedJobs: records.filter(record => record.relationship === 'owner').length,
        assignedJobs: records.filter(record => record.relationship === 'assigned').length,
      },
      range: {
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      },
    };
  };
  
export const fetchJobCount = async (userId: string) => {
  const jobs = await Jobs.find({ userId }).lean();
  const now = new Date();

  let totalPendingJobs = 0;
  let totalActiveJobs = 0;
  let totalPausedJobs = 0;
  let totalCompletedJobs = 0;
  let totalOverdueJobs = 0;

  jobs.forEach(job => {
    const status = resolveJobLifecycleStatus(job, now);
    if ([JobStatusEnum.draft, JobStatusEnum.listed, JobStatusEnum.pending, JobStatusEnum.in_review].includes(status as JobStatusEnum)) totalPendingJobs++;
    if (status === JobStatusEnum.paused) totalPausedJobs++;
    if (status === JobStatusEnum.complete) totalCompletedJobs++;
    if (status === JobStatusEnum.overdue) totalOverdueJobs++;
    if (status === JobStatusEnum.active) totalActiveJobs++;
  });

  return {
    totalPendingJobs,
    totalActiveJobs,
    totalOverdueJobs,
    totalPausedJobs,
    totalCompletedJobs
  };
};
export const fetchProjectCounts = async (userId: string) => {
  if (!Types.ObjectId.isValid(userId)) throw new BadRequestError('Valid user is required');
  const userProjects = await Project.find({ user: userId }).select('_id status directJobStatus').lean();
  const userProjectIds = userProjects.map(project => project._id);
  const acceptedProjectIds = userProjects
    .filter(project => [ProjectStatusEnum.accepted, ProjectStatusEnum.completed].includes(project.status as ProjectStatusEnum)
      || project.directJobStatus === ProjectStatusEnum.accepted)
    .map(project => project._id);
  const jobs = await Jobs.find({
    $or: [
      { acceptedApplicationId: { $in: userProjectIds } },
      { applications: { $in: acceptedProjectIds } },
    ],
    status: { $in: [JobStatusEnum.active, JobStatusEnum.paused, JobStatusEnum.complete, JobStatusEnum.overdue] },
  }).lean();

  const currentDate = new Date();
  const threeDaysAhead = new Date(currentDate.getTime() + 3 * 86400000);
  const resolved = jobs.map(job => ({ job, status: resolveJobLifecycleStatus(job, currentDate) }));
  const totalActiveProjects = resolved.filter(item => item.status === JobStatusEnum.active).length;
  const totalOverdueProjects = resolved.filter(item => item.status === JobStatusEnum.overdue).length;
  const totalPausedProjects = resolved.filter(item => item.status === JobStatusEnum.paused).length;
  const totalCompletedProjects = resolved.filter(item => item.status === JobStatusEnum.complete).length;
  const totalDueProjects = resolved.filter(item => {
    if (item.status !== JobStatusEnum.active) return false;
    const dueDate = calculateJobDueDate(item.job);
    return Boolean(dueDate && dueDate > currentDate && dueDate <= threeDaysAhead);
  }).length;
  const totalPendingProjects = userProjects.filter(project =>
    [ProjectStatusEnum.pending, ProjectStatusEnum.applied, ProjectStatusEnum.in_review].includes(project.status as ProjectStatusEnum),
  ).length;

  return {
    totalPendingProjects,
    totalActiveProjects,
    totalPausedProjects,
    totalCompletedProjects,
    totalOverdueProjects,
    totalDueProjects,
  };
};
export const projectAnalytics = async (year?: number, month?: number, startDate?: string, endDate?: string, userId?: string) => {
  if (!userId || !Types.ObjectId.isValid(String(userId))) throw new BadRequestError('Valid user is required');
  const { start, end, month: resolvedMonth } = resolveAnalyticsRange(year, month, startDate, endDate);
  const projects = await Project.find({ user: userId })
    .select('_id status directJobStatus acceptedAt updatedAt')
    .lean();
  const projectById = new Map(projects.map(project => [String(project._id), project]));
  const projectIds = projects.map(project => project._id);
  const jobs = await Jobs.find({
    $or: [
      { acceptedApplicationId: { $in: projectIds } },
      { applications: { $in: projectIds } },
    ],
  }).lean();

  const records: JobAnalyticsRecord[] = jobs.flatMap((job: any) => {
    const applicationIds = [job.acceptedApplicationId, ...(job.applications || [])]
      .filter(Boolean)
      .map((id: any) => String(id));
    const project = applicationIds.map((id: string) => projectById.get(id)).find((candidate: any) => {
      if (!candidate) return false;
      return [ProjectStatusEnum.accepted, ProjectStatusEnum.completed].includes(candidate.status)
        || candidate.directJobStatus === ProjectStatusEnum.accepted
        || (String(job.acceptedApplicationId || '') === String(candidate._id)
          && [JobStatusEnum.active, JobStatusEnum.paused, JobStatusEnum.complete, JobStatusEnum.overdue].includes(job.status));
    });
    if (!project) return [];
    const relationshipDate = validDate(project.acceptedAt)
      || validDate(job.acceptedAt)
      || validDate(job.startDate)
      || validDate((project as any).updatedAt)
      || validDate(job.createdAt);
    return relationshipDate ? [{ job, relationship: 'assigned' as const, relationshipDate }] : [];
  }).filter(record =>
    record.relationshipDate.getTime() >= start.valueOf() && record.relationshipDate.getTime() <= end.valueOf(),
  );

  const interval: moment.unitOfTime.StartOf = resolvedMonth ? 'day' : 'month';
  const periods = [];
  for (let cursor = start.clone().startOf(interval); cursor.isSameOrBefore(end); cursor.add(1, interval)) {
    const periodStart = cursor.clone().startOf(interval).valueOf();
    const periodEnd = cursor.clone().endOf(interval).valueOf();
    const summary = summarizeJobAnalyticsPeriod(
      records.filter(record => {
        const value = record.relationshipDate.getTime();
        return value >= periodStart && value <= periodEnd;
      }),
      cursor.format(resolvedMonth ? 'MMM D, YYYY' : 'MMM YYYY'),
    );
    periods.push({
      period: summary.period,
      totalProjects: summary.totalJobs,
      totalActiveProjects: summary.totalActiveJobs,
      totalOverdueProjects: summary.totalOverdueJobs,
      totalPausedProjects: summary.totalPausedJobs,
      totalCompletedProjects: summary.totalCompletedJobs,
    });
  }

  const totals = periods.reduce((result, period) => ({
    totalProjects: result.totalProjects + period.totalProjects,
    totalActiveProjects: result.totalActiveProjects + period.totalActiveProjects,
    totalOverdueProjects: result.totalOverdueProjects + period.totalOverdueProjects,
    totalPausedProjects: result.totalPausedProjects + period.totalPausedProjects,
    totalCompletedProjects: result.totalCompletedProjects + period.totalCompletedProjects,
  }), {
    totalProjects: 0,
    totalActiveProjects: 0,
    totalOverdueProjects: 0,
    totalPausedProjects: 0,
    totalCompletedProjects: 0,
  });

  return {
    ...totals,
    periods,
    range: { startDate: start.toISOString(), endDate: end.toISOString() },
  };
};

export const fetchAllJobsForAdminDashboard = async () => {
  return await Jobs.countDocuments();
};

export const fetchAllUserJobsAdmin = async (userId: string) => {
  const jobs = await Jobs.find({ userId })
  .sort({ createdAt: -1 })
  .populate('applications', 'title description status user')
  .lean();

  return withJobsDisplayStatus(jobs, userId);
};


export const fetchAllJobsAdmin = async (status: string, page: number, limit: number, search: any) => {
  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.max(1, Number(limit));
  const skip = (pageNum - 1) * limitNum;

  let matchQuery: any = {};

  if (status === 'notStarted') {
    matchQuery.status = { $in: [JobStatusEnum.listed, JobStatusEnum.pending as any] } as any;
  } else if (status === 'inProgress') {
    matchQuery.status = JobStatusEnum.active;
  } else if (status === 'completed') {
    matchQuery.status = JobStatusEnum.complete;
  }

  const pipeline: PipelineStage[] = [
    {
      $lookup: {
        from: 'Users',
        localField: 'userId',
        foreignField: '_id',
        as: 'user'
      }
    } as PipelineStage,
    {
      $unwind: {
        path: '$user',
        preserveNullAndEmptyArrays: true
      }
    } as PipelineStage,
    {
      $match: {
        ...matchQuery,
        ...(search ? {
          $or: [
            { title: { $regex: search, $options: 'i' } },
            { description: { $regex: search, $options: 'i' } },
            { jobId: { $regex: search, $options: 'i' } },
            { 'user.userName': { $regex: search, $options: 'i' } },
            { 'user.fullName': { $regex: search, $options: 'i' } }
          ]
        } : {})
      }
    } as PipelineStage
  ];

  const jobsPipeline: PipelineStage[] = [
    ...pipeline,
    { $sort: { createdAt: -1 } } as PipelineStage,
    { $skip: Number(skip) } as PipelineStage,
    { $limit: Number(limitNum) } as PipelineStage
  ];

  const countPipeline: PipelineStage[] = [
    ...pipeline,
    { $count: 'total' } as PipelineStage
  ];

  const [jobs, countResult] = await Promise.all([
    Jobs.aggregate(jobsPipeline),
    Jobs.aggregate(countPipeline)
  ]);

  const totalJobs = countResult[0]?.total || 0;

  return {
    totalJobs,
    jobs,
    page: pageNum,
    totalPages: Math.ceil(totalJobs / limitNum)
  };
};
export const fetchAllLikedJobs = async (userId: string) => {

  
  const likedJobs = await JobLike.countDocuments({ user: userId });

  return {
    totalLikedJobs: likedJobs,
  };
};

export const fetchJobLeads = async (userId: string, page: number, limit: number)=>{
  const skip = (page - 1) * limit;

  const businesses = await Business.find({ userId: userId }).exec();

    let offeredServices: string[] = [];
  businesses.forEach(business => {
    if (business.services && business.services.length) {
      offeredServices = offeredServices.concat(business.services);
    }
  });
  offeredServices = Array.from(new Set(offeredServices));

  const filter = {
    service: { $in: offeredServices },
    isClosed: false,
    userId: { $ne: userId }
  };

  const [jobs, total] = await Promise.all([
    Jobs.find(filter).skip(skip).limit(limit).exec(),
    Jobs.countDocuments(filter)
  ]);

  return {
    leadJobs: jobs,
    page,
    totalPages: Math.ceil(total / limit),
    totalLeads: total,
  };
}

export const updateMilestone = async (
  jobId: string,
  milestoneId: string,
  updateData: any
) => {
 return await Jobs.updateOne(
    { _id: jobId, 'milestones._id': milestoneId },
    {
      $set: {
        'milestones.$.paymentStatus': updateData.paymentStatus,
        'milestones.$.paymentInfo': updateData.paymentInfo,
      },
    }
  );
};

export const createRecurringJob = async (payload: IRecurringJob)=>{
  return await RecurringJob.create(payload);
};

export const fetchRecurringJobBySourceJob = async (jobId: string) => {
  return RecurringJob.findOne({ jobId });
};

export const deactivateRecurringJobBySourceJob = async (jobId: string) => {
  return RecurringJob.updateMany({ jobId }, { $set: { isActive: false } });
};

export const findRecurringJobsDue = async (today: Date) => {
  const normalizedToday = startOfDay(today); 

  return await RecurringJob.find({
    isActive: { $ne: false },
    nextMaintenanceDate: { $lte: normalizedToday }, 
    endDate: { $gte: normalizedToday }, 
  });
};

export const findRecurringJobsWithReminders = async (today: Date) => {
  const formattedDate = format(today, 'yyyy-MM-dd'); 

  return await RecurringJob.find({
    isActive: { $ne: false },
    'reminderDates.day': formattedDate, 
  });
};

export const activePendingJobs = async () => {
  return await Jobs.find({
    status: { $in: ["active", "paused"] },
    isClosed: false,
  });
};

export const fetchAllRecurringJobs = async (userId: string, limit: number, page: number) => {
  const ownedJobIds = await Jobs.find({ userId }).distinct('_id');
  const query = { jobId: { $in: ownedJobIds } };
  const [jobs, totalJobs] = await Promise.all([
    RecurringJob.find(query)
      .populate('jobId')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip((page - 1) * limit),
    RecurringJob.countDocuments(query),
  ]);

  return{
    totalJobs,
    jobs
  }
};

export const buildVisibleJobsQuery = (userId: string, userProjectIds: any[]) => ({
  $or: [
    { userId },
    { acceptedApplicationId: { $in: userProjectIds } },
  ],
});

export type JobOrderBy = "newest" | "oldest";

export const jobCreatedAtSort = (orderBy: JobOrderBy = "newest"): { createdAt: 1 | -1 } => ({
  createdAt: orderBy === "oldest" ? 1 : -1,
});

export const fetchJobsByUserId = async(userId: string, orderBy: JobOrderBy = "newest")=>{
  const userProjects = await Project.find({ user: userId }).select('_id');
  const userProjectIds = userProjects.map(project => project._id);
  const jobs = await Jobs.find(buildVisibleJobsQuery(userId, userProjectIds))
    .populate('applications', 'status user counterOffers.madeByRole')
    .sort(jobCreatedAtSort(orderBy));
  return await withJobAttention(withJobsDisplayStatus(jobs, userId), userId);
}
