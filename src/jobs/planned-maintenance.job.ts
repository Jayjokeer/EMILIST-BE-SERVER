import cron from 'node-cron';
import * as jobService from '../services/job.service';
import * as projectService from '../services/project.service';
import { format } from 'date-fns';
import { calculateNextMaintenanceDate } from '../utils/utility';
import { IProject } from '../interfaces/project.interface';
import * as authService from '../services/auth.service';
import { generateReminderEmail } from '../utils/templates';
import { sendEmail } from '../utils/send_email';
import { JobStatusEnum, JobType, MilestoneEnum, MilestonePaymentStatus } from '../enums/jobs.enum';

// cron.schedule('*/20 * * * * *', async () => {
cron.schedule('0 0 * * *', async () => {
  console.log('Running daily recurring job check...');

  try {
    const today = new Date();
    // today.setHours(0, 0, 0, 0);
    console.log(today)
    const recurringJobs = await jobService.findRecurringJobsDue(today);
    console.log(recurringJobs)
    for (const recurring of recurringJobs) {
      if (recurring.endDate < today) {
        console.log(`Skipping recurring job ${recurring._id} as endDate has passed.`);
        continue;
      }

      const originalJob = await jobService.fetchJobByIdWithUserId(String(recurring.jobId));
      if (!originalJob) {
        console.log(`Original job ${recurring.jobId} not found. Skipping.`);
        continue;
      }

      const acceptedProject: any = originalJob.acceptedApplicationId;
      const artisanId = acceptedProject?.user?._id || acceptedProject?.user;
      if (!artisanId) {
        console.log(`Original job ${recurring.jobId} has no accepted artisan. Skipping.`);
        continue;
      }

      const newJobData: any = { ...originalJob.toObject(), userId: originalJob.userId };
      delete (newJobData as any)._id;
      delete newJobData.__v;
      delete newJobData.createdAt;
      delete newJobData.updatedAt;
      delete newJobData.acceptedAt;
      delete newJobData.pausedDate;
      delete newJobData.review;
      delete newJobData.recurringJobId;
      newJobData.status = JobStatusEnum.pending;
      newJobData.type = JobType.direct;
      newJobData.isClosed = false;
      newJobData.isRecurring = false;
      newJobData.applications = [];
      newJobData.acceptedApplicationId = undefined;
      newJobData.milestones = (newJobData.milestones || []).map((milestone: any) => ({
        timeFrame: milestone.timeFrame,
        achievement: milestone.achievement,
        amount: milestone.amount,
        currency: milestone.currency,
        status: MilestoneEnum.pending,
        paymentStatus: MilestonePaymentStatus.unpaid,
      }));
      const newJob = await jobService.createJob(newJobData);

      const projectPayload = {
        job: newJob._id,
        user: artisanId,
        creator: originalJob.userId,
        directJobStatus: 'pending',
      } as IProject;

      const newProject = await projectService.createProject(projectPayload);

      newJob.applications = [String(newProject._id)];
      newJob.acceptedApplicationId = String(newProject._id);
      await newJob.save();

      recurring.childJobs.push(newJob._id);
      recurring.nextMaintenanceDate = calculateNextMaintenanceDate(recurring.nextMaintenanceDate, recurring.frequency);
      await recurring.save();

      console.log(`Created new job ${newJob._id} from recurring job ${recurring._id}`);
    }

    const reminders = await jobService.findRecurringJobsWithReminders(today);
    for (const reminder of reminders) {
        const job = await jobService.fetchJobById(String(reminder.jobId));
        if (!job) continue;

      const user = await authService.findUserWithoutDetailsById(job.userId);
      if (!user) continue;

      const formattedDate = format( reminder.startDate, 'yyyy-MM-dd');
      const { subject, html } = generateReminderEmail(user.userName, formattedDate);

      await sendEmail(user.email, subject, html);
      console.log(`Sent reminder for recurring job ${ reminder._id}`);
    }

  } catch (error) {
    console.error('Error in recurring job cron:', error);
  }
});
