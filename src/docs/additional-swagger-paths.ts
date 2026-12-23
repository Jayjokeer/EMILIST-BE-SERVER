type HttpMethod = 'get' | 'post' | 'patch' | 'put' | 'delete';

interface RouteDoc {
  path: string;
  method: HttpMethod;
  tag: string;
  summary: string;
  description?: string;
  auth?: boolean;
  multipart?: boolean;
  multipartFileField?: string;
  multipartFileMaxCount?: number;
  bodyExample?: Record<string, unknown>;
  bodyProperties?: Record<string, unknown>;
  requiredBodyFields?: string[];
  queryParams?: string[];
  successStatus?: string;
  responseExample?: unknown;
}

const id = '64e1a2b3c4d5e6f7a8b9c0d1';
const businessId = '64aa1b2c3d4e5f6a7b8c9ab';
const productId = '64bb1b2c3d4e5f6a7b8c9cd';
const businessReviewsResponseExample = {
  message: 'success',
  data: {
    averageRating: 4.2,
    averageCommunicationRating: 4.6,
    recommendationPercentage: 80,
    totalReviews: 5,
    ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
    ratingBreakdown: [
      { rating: 5, label: '5 Stars', count: 3, percentage: 60 },
      { rating: 4, label: '4 Stars', count: 1, percentage: 20 },
      { rating: 3, label: '3 Stars', count: 0, percentage: 0 },
      { rating: 2, label: '2 Stars', count: 0, percentage: 0 },
      { rating: 1, label: '1 Star', count: 1, percentage: 20 },
    ],
    reviewSummary: {
      totalReviews: 5,
      averageRating: 4.2,
      averageCommunicationRating: 4.6,
      recommendationPercentage: 80,
      ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
      ratingBreakdown: [{ rating: 5, label: '5 Stars', count: 3, percentage: 60 }],
    },
    reviews: [{
      _id: id,
      rating: 5,
      comment: 'Excellent work and communication.',
      note: 'Excellent work and communication.',
      rateCommunication: 5,
      isRecommendVendor: true,
      helpfulCount: 2,
      notHelpfulCount: 0,
      reviewedAt: '2026-11-27T09:00:00.000Z',
      user: { _id: id, fullName: 'John Smith', userName: 'johnsmith', displayImage: null, profileImage: null },
    }],
    pagination: { page: 1, limit: 10, total: 5, pages: 1, hasNextPage: false, hasPreviousPage: false },
    filters: { sortBy: 'newest' },
  },
};

const querySchema = (name: string) => {
  if (['page', 'limit', 'hours', 'year', 'month'].includes(name)) {
    return { type: 'integer', minimum: name === 'page' || name === 'limit' ? 1 : undefined };
  }
  if (name === 'isHelpful') return { type: 'boolean' };
  if (/^(?:startDate|endDate|date)$/i.test(name)) return { type: 'string', format: 'date' };
  if (/Id$/.test(name)) return { type: 'string', pattern: '^[a-fA-F0-9]{24}$' };
  return { type: 'string' };
};

const operationIdFor = (route: RouteDoc) => `${route.method}_${route.path}`
  .replace(/[{}]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '_')
  .replace(/^_|_$/g, '');

/**
 * Routes that were historically missing from the hand-written Swagger spec.
 * Keep this list in sync with src/routes. The larger Jobs/Wallet/Promo sections
 * remain hand-written in swagger.ts because they have richer, endpoint-specific
 * schemas and examples there.
 */
const routes: RouteDoc[] = [
  // Authentication and user profile
  { path: '/auth', method: 'get', tag: 'Auth', summary: 'API welcome message', auth: false },
  { path: '/auth/sign-up', method: 'post', tag: 'Auth', summary: 'Register a user', description: 'Registers a user. referralCode is optional and attributes a QR/referral-link registration to the inviter whose uniqueId matches the code.', auth: false, bodyExample: { email: 'jane@example.com', password: 'Password123!', referralCode: 'Toks13356' } },
  { path: '/auth/login', method: 'post', tag: 'Auth', summary: 'Log in', auth: false, bodyExample: { email: 'jane@example.com', password: 'Password123!' }, successStatus: '200' },
  { path: '/auth/verify-email', method: 'post', tag: 'Auth', summary: 'Verify email address', auth: false, bodyExample: { email: 'jane@example.com', otp: '123456' }, successStatus: '200' },
  { path: '/auth/forgot-password', method: 'post', tag: 'Auth', summary: 'Request password reset OTP', auth: false, bodyExample: { email: 'jane@example.com' }, successStatus: '200' },
  { path: '/auth/verify-password-otp', method: 'post', tag: 'Auth', summary: 'Verify password reset OTP', auth: false, bodyExample: { email: 'jane@example.com', otp: '123456' }, successStatus: '200' },
  { path: '/auth/reset-password', method: 'post', tag: 'Auth', summary: 'Reset password', auth: false, bodyExample: { email: 'jane@example.com', password: 'NewPassword123!', confirmPassword: 'NewPassword123!' }, successStatus: '200' },
  { path: '/auth/admin-triggered-password-reset', method: 'post', tag: 'new-admin', summary: 'Complete a customer password reset issued by an admin', auth: false, bodyExample: { token: 'ONE_TIME_ADMIN_TOKEN', password: 'NewPassword123!', confirmPassword: 'NewPassword123!' }, successStatus: '200' },
  { path: '/auth/upload-image', method: 'post', tag: 'Auth', summary: 'Upload one image', auth: false, multipart: true },
  { path: '/auth/upload-files', method: 'post', tag: 'Auth', summary: 'Upload multiple files', auth: false, multipart: true },
  { path: '/auth/resend-otp', method: 'post', tag: 'Auth', summary: 'Resend verification OTP', auth: false, bodyExample: { email: 'jane@example.com' }, successStatus: '200' },
  { path: '/auth/google', method: 'get', tag: 'Auth', summary: 'Start Google OAuth login', description: 'Redirect the browser here. Pass the initiating frontend window.location.origin so the backend callback can return to the same approved frontend. Only https://emilist-v2.vercel.app and http://localhost:3000 are accepted; production is the fallback.', auth: false, queryParams: ['origin'] },
  { path: '/auth/google/callback', method: 'get', tag: 'Auth', summary: 'Google OAuth callback', description: 'Registered Google callback hosted by the backend. Passport validates server-backed OAuth state; on success the backend sets the HttpOnly, Secure, SameSite=None sessionId cookie and redirects to the approved initiating frontend.', auth: false },
  { path: '/auth/add-click', method: 'patch', tag: 'Auth', summary: 'Increment shared-link click count', auth: false },
  { path: '/auth/subscribe-newsletter', method: 'post', tag: 'Auth', summary: 'Subscribe to newsletter', auth: false, bodyExample: { email: 'jane@example.com' }, successStatus: '200' },
  {
    path: '/auth/user-details/{userId}',
    method: 'get',
    tag: 'Auth',
    summary: 'Fetch a complete public user profile with reputation and three newest reviews',
    description: 'Returns public-safe profile and business information. completedJobs is the number completed as an artisan; completedJobsAsOwner is returned separately. Reputation combines reviews attached to any of the user businesses and reviews written directly about the user as a job owner. reviews is capped at the three newest entries. Private authentication, phone, wallet, subscription, banking, and comparison fields are never exposed.',
    auth: false,
    responseExample: {
      message: 'success',
      data: {
        _id: id,
        firstName: 'Jane',
        lastName: 'Doe',
        fullName: 'Jane Doe',
        userName: 'janedoe',
        uniqueId: 'ABC123',
        displayImage: null,
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
        bio: 'Experienced plumbing professional',
        level: 'three',
        isVerified: true,
        businesses: [{ _id: businessId, businessName: 'FlowMaster Plumbing Services', services: ['Plumber'], startingPrice: 15000, currency: 'NGN' }],
        completedJobs: 12,
        completedJobsAsArtisan: 12,
        completedJobsAsOwner: 3,
        averageRating: 4.2,
        totalReviews: 5,
        ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
        ratingBreakdown: [
          { rating: 5, label: '5 Stars', count: 3, percentage: 60 },
          { rating: 4, label: '4 Stars', count: 1, percentage: 20 },
          { rating: 3, label: '3 Stars', count: 0, percentage: 0 },
          { rating: 2, label: '2 Stars', count: 0, percentage: 0 },
          { rating: 1, label: '1 Star', count: 1, percentage: 20 },
        ],
        reviews: [{ _id: id, reviewType: 'expert', rating: 5, note: 'Excellent work', reviewedAt: '2026-11-27T09:00:00.000Z', user: { _id: id, fullName: 'John Smith', displayImage: null } }],
        reviewSummary: { averageRating: 4.2, averageCommunicationRating: 4.5, recommendationPercentage: 80, totalReviews: 5 },
      },
    },
  },
  {
    path: '/auth/user-details/{userId}/reviews',
    method: 'get',
    tag: 'Auth',
    summary: 'Fetch all reviews for a user with pagination and full comments',
    description: 'Use type=expert for reviews of the user businesses, type=job_owner for reviews written about the user as a job owner, or type=all to combine both. Each review includes its full comment/note, reviewer identity and image, timestamp, rating, context IDs, helpful counts, communication rating, recommendation flag, and reviewType.',
    auth: false,
    queryParams: ['page', 'limit', 'sortBy', 'type'],
    responseExample: {
      message: 'success',
      data: {
        averageRating: 4.2,
        averageCommunicationRating: 4.5,
        recommendationPercentage: 80,
        totalReviews: 5,
        ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
        ratingBreakdown: [{ rating: 5, label: '5 Stars', count: 3, percentage: 60 }],
        reviews: [{ _id: id, reviewType: 'expert', businessId, jobId: null, business: { _id: businessId, businessName: 'FlowMaster Plumbing Services', uniqueId: 'ABC123', displayImage: null }, job: null, rating: 5, comment: 'Excellent work and communication.', note: 'Excellent work and communication.', rateCommunication: 5, isRecommendVendor: true, helpfulCount: 2, notHelpfulCount: 0, reviewedAt: '2026-11-27T09:00:00.000Z', user: { _id: id, fullName: 'John Smith', userName: 'johnsmith', displayImage: null, profileImage: null } }],
        pagination: { page: 1, limit: 10, total: 5, pages: 1, hasNextPage: false, hasPreviousPage: false },
        filters: { sortBy: 'newest', type: 'all' },
      },
    },
  },
  {
    path: '/auth/user-review/{reviewId}/helpful',
    method: 'post',
    tag: 'Auth',
    summary: 'Toggle whether a job-owner review is helpful or not helpful',
    description: 'Authenticated endpoint for reviews written about users/job owners. Pass isHelpful=true to toggle a helpful vote, or isHelpful=false to toggle a not-helpful vote. Selecting one removes the opposite vote. Sending the same value again removes the existing vote.',
    queryParams: ['isHelpful'],
    successStatus: '200',
    responseExample: {
      message: 'success',
      data: {
        reviewId: id,
        reviewType: 'user',
        reviewedUserId: '64e1a2b3c4d5e6f7a8b9c0d2',
        helpfulCount: 3,
        notHelpfulCount: 0,
        isHelpful: true,
        isNotHelpful: false,
      },
    },
  },
  { path: '/auth/log-out', method: 'get', tag: 'Auth', summary: 'Log out', description: 'Accepts bearer or session-cookie authentication, revokes stored Google access when applicable, clears sessionId, and destroys the server session.' },
  { path: '/auth/log-out', method: 'post', tag: 'Auth', summary: 'Log out (preferred)', description: 'Credentialed logout endpoint. Clears sessionId and destroys the server session. The frontend must send credentials: include.' },
  { path: '/auth/update-profile', method: 'patch', tag: 'Auth', summary: 'Update the authenticated user profile', multipart: true, bodyExample: { firstName: 'Jane', lastName: 'Doe', gender: 'female', countryCode: '+234', languages: ['English'], houseAddress: '12 Admiralty Way', mobile: '8012345678', city: 'Lagos', state: 'Lagos', country: 'Nigeria', bio: 'Experienced professional' } },
  { path: '/auth/change-password', method: 'patch', tag: 'Auth', summary: 'Change password', bodyExample: { oldPassword: 'Password123!', newPassword: 'NewPassword123!', confirmPassword: 'NewPassword123!' } },
  { path: '/auth/current-user', method: 'get', tag: 'Auth', summary: 'Fetch the authenticated user with completed profile and expert summaries', description: 'Accepts either Authorization: Bearer <token> or the Google sessionId cookie. Browser requests using the cookie must send credentials: include.', responseExample: { message: 'success', data: { token: 'JWT_TOKEN', userData: { _id: id, firstName: 'Jane', lastName: 'Doe', userName: 'jane', uniqueId: 'ABC123', email: 'jane@example.com', displayImage: null, businesses: [], isEmailVerified: true, isProfileComplete: false, isVerified: false, role: 'user', status: 'active', level: 'one', isPrimeMember: false, requestedVerification: false, createdAt: '2026-11-27T10:00:00.000Z', updatedAt: '2026-11-27T10:00:00.000Z' } } } },
  { path: '/auth/deactivate-user', method: 'patch', tag: 'Auth', summary: 'Deactivate the authenticated user' },
  { path: '/auth/get-specific-user', method: 'get', tag: 'Auth', summary: 'Find a user', queryParams: ['identifier'] },
  { path: '/auth/invite-user', method: 'get', tag: 'Auth', summary: 'Invite a user', queryParams: ['email'] },
  { path: '/auth/request-verificaton', method: 'get', tag: 'Auth', summary: 'Request account verification' },
  { path: '/auth/insights', method: 'get', tag: 'Auth', summary: 'Fetch user insights' },
  { path: '/auth/update-account-details', method: 'patch', tag: 'Auth', summary: 'Update payout account details', bodyExample: { password: 'Password123!', number: '0123456789', bank: 'GTBank', holdersName: 'Jane Doe' } },
  { path: '/auth/pay-for-verification', method: 'post', tag: 'Auth', summary: 'Pay for account verification', bodyExample: { paymentMethod: 'Card', currency: 'NGN', redirectUrl: 'https://example.com/payment/callback' } },
  { path: '/auth/delete-user/{userId}', method: 'delete', tag: 'Auth', summary: 'Delete a user' },
  { path: '/auth/get-profile-context', method: 'get', tag: 'Auth', summary: 'Get profile onboarding context', queryParams: ['newBusiness'] },
  { path: '/auth/add-profile', method: 'post', tag: 'Auth', summary: 'Create or edit a user profile', multipart: true, bodyExample: { firstName: 'Jane', lastName: 'Doe', countryCode: '+234', mobile: '8012345678', languages: ['English', 'Yoruba'], houseAddress: '12 Admiralty Way', city: 'Lagos', state: 'Lagos', country: 'Nigeria', bio: 'Experienced professional' }, successStatus: '200' },
  { path: '/support/requests', method: 'post', tag: 'new-admin', summary: 'Submit a customer support request with optional uploaded image attachments', description: 'Send multipart/form-data. Add each JPG, PNG, or WEBP image under the attachments field; do not send attachment URLs. Up to 10 images of 10 MB each are accepted.', multipart: true, multipartFileField: 'attachments', multipartFileMaxCount: 10, requiredBodyFields: ['subject', 'description'], bodyProperties: { subject: { type: 'string', minLength: 3, maxLength: 150 }, description: { type: 'string', minLength: 3, maxLength: 5000 }, category: { type: 'string' }, priority: { type: 'string' }, linkedType: { type: 'string', enum: ['job', 'customer', 'listing', 'payment', 'order'] }, linkedRecordId: { type: 'string' } }, bodyExample: { subject: 'Payment not reflected', description: 'My completed job payment is not visible in my wallet.', category: 'payment', priority: 'normal', linkedType: 'payment', linkedRecordId: id } },
  { path: '/support/requests', method: 'get', tag: 'Support', summary: 'List the authenticated user support tickets', queryParams: ['page', 'limit', 'status', 'category'] },
  { path: '/support/requests/{requestId}', method: 'get', tag: 'Support', summary: 'Fetch an owned support ticket and its conversation' },
  { path: '/support/requests/{requestId}/replies', method: 'post', tag: 'new-admin', summary: 'Reply to an owned support ticket with optional uploaded image attachments', multipart: true, multipartFileField: 'attachments', multipartFileMaxCount: 10, requiredBodyFields: ['message'], bodyProperties: { message: { type: 'string', maxLength: 5000 } }, bodyExample: { message: 'Here is another photo showing the unfinished work.' } },
  { path: '/support/job-invoice-disputes', method: 'post', tag: 'Support', summary: 'Raise a support dispute with uploaded image evidence for a job milestone invoice', description: 'The job owner may use owner_unsatisfied_work or owner_additional_cost_reason. The accepted artisan may use artisan_additional_cost_unpaid after the original amount was paid without the additional amount, or artisan_invoice_unpaid_overdue after the invoice remains unpaid for 7 days. Open disputes prevent contract closure.', multipart: true, multipartFileField: 'attachments', multipartFileMaxCount: 10, requiredBodyFields: ['jobId', 'milestoneId', 'disputeType', 'reason'], bodyProperties: { jobId: { type: 'string' }, milestoneId: { type: 'string' }, invoiceId: { type: 'string' }, subject: { type: 'string', maxLength: 150 }, reason: { type: 'string', minLength: 10, maxLength: 5000 }, disputeType: { type: 'string', enum: ['owner_unsatisfied_work', 'owner_additional_cost_reason', 'artisan_additional_cost_unpaid', 'artisan_invoice_unpaid_overdue'] } }, bodyExample: { jobId: id, milestoneId: id, invoiceId: id, disputeType: 'owner_unsatisfied_work', subject: 'Work does not meet the agreed requirements', reason: 'The completed work does not match the agreed milestone requirements.' } },
  { path: '/jobs/{jobId}/review-owner', method: 'post', tag: 'Jobs', summary: 'Allow the accepted artisan to review the job owner after contract closure', description: 'Only the accepted artisan may submit one review per job. A successful response includes hasReviewedJobOwner=true and canReviewJobOwner=false. GET /jobs/fetch-job-by-id returns the same flags plus jobOwnerReview so the frontend can hide or disable the review action before submission.', bodyExample: { rating: 5, comment: 'Clear requirements and prompt communication.', rateCommunication: 5, isRecommendOwner: true } },
  {
    path: '/jobs/{jobId}/cancel',
    method: 'patch',
    tag: 'Jobs',
    summary: 'Cancel a job owned by the authenticated user',
    description: 'Cancellation is allowed before the job is completed or closed and only when it has no unresolved milestone dispute, paid/processing milestone, or pending/processing/completed job transaction. All non-completed applications are marked cancelled, the accepted artisan receives an actionable notification, and any recurrence plan sourced from the job is stopped. Use support when money or a dispute is already involved.',
    requiredBodyFields: ['reason'],
    bodyProperties: { reason: { type: 'string', minLength: 5, maxLength: 1000 } },
    bodyExample: { reason: 'The work is no longer required.' },
    responseExample: {
      message: 'success',
      data: {
        job: {
          _id: id,
          title: 'Repair leaking pipe',
          status: 'cancelled',
          isListed: false,
          cancellation: {
            reason: 'The work is no longer required.',
            previousStatus: 'listed',
            cancelledBy: id,
            cancelledAt: '2026-11-30T10:00:00.000Z',
          },
        },
      },
    },
  },
  { path: '/jobs/{jobId}/convert-to-recurring', method: 'patch', tag: 'Jobs', summary: 'Convert an existing owned job into a recurring maintenance plan', description: 'The source job is retained as the recurrence template and is not duplicated immediately. It must belong to the authenticated job owner, must not be draft, in review, or cancelled, and must have an accepted artisan. Weekly, Monthly, and Quarterly are supported. startDate is the recurrence anchor; the first child job is generated one frequency interval after it. The end date must allow at least one occurrence. Each reminder day must be an ISO date within the recurrence range. A job can only have one recurrence plan.', requiredBodyFields: ['frequency', 'startDate', 'endDate'], bodyProperties: { frequency: { type: 'string', enum: ['Weekly', 'Monthly', 'Quarterly'] }, startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date' }, reminderDates: { type: 'array', items: { type: 'object', required: ['day'], properties: { day: { type: 'string', format: 'date' } } } } }, bodyExample: { frequency: 'Monthly', startDate: '2026-12-01', endDate: '2027-12-01', reminderDates: [{ day: '2026-12-25' }] }, successStatus: '201', responseExample: { message: 'success', data: { sourceJobId: id, isRecurring: true, recurringJob: { _id: '64e1a2b3c4d5e6f7a8b9c0d2', jobId: id, frequency: 'Monthly', startDate: '2026-12-01T00:00:00.000Z', endDate: '2027-12-01T00:00:00.000Z', nextMaintenanceDate: '2027-01-01T00:00:00.000Z', reminderDates: [{ day: '2026-12-25', reminded: false }], childJobs: [] }, assignedArtisanId: '64e1a2b3c4d5e6f7a8b9c0d3' } } },

  // Business/expert profiles
  { path: '/business/register-business', method: 'post', tag: 'Business', summary: 'Register a business/expert profile', multipart: true },
  { path: '/business/update-business/{businessId}', method: 'patch', tag: 'Business', summary: 'Update a business profile and replace certification images', description: 'Send multipart/form-data. certification is a JSON array. To replace an existing certificate image, include that certificate id in the array and upload its replacement using certificate_0, certificate_1, etc., matching the array index. A replacement overwrites the stored image URL.', multipart: true, bodyExample: { certification: [{ id: '64f1a2b3c4d5e6f7a8b9c0ac', issuingOrganisation: 'Nigerian Institute of Builders' }] } },
  {
    path: '/business/fetch-single-business/{businessId}',
    method: 'get',
    tag: 'Business',
    summary: 'Fetch a business profile, review summary, and at most three newest enriched reviews',
    description: 'ratingDistribution provides direct star-to-count lookup. ratingBreakdown is ordered from 5 stars to 1 star and contains count and percentage for the review breakdown panel. reviews contains no more than the three newest comments; use GET /business/{businessId}/reviews for the complete paginated list.',
    auth: false,
    queryParams: ['userId'],
    responseExample: {
      message: 'success',
      data: {
        business: {
          _id: businessId,
          businessName: 'FlowMaster Plumbing Services',
          totalReviews: 5,
          averageRating: 4.2,
          ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
          ratingBreakdown: [
            { rating: 5, label: '5 Stars', count: 3, percentage: 60 },
            { rating: 4, label: '4 Stars', count: 1, percentage: 20 },
            { rating: 3, label: '3 Stars', count: 0, percentage: 0 },
            { rating: 2, label: '2 Stars', count: 0, percentage: 0 },
            { rating: 1, label: '1 Star', count: 1, percentage: 20 },
          ],
          reviewSummary: {
            totalReviews: 5,
            averageRating: 4.2,
            averageCommunicationRating: 4.6,
            recommendationPercentage: 80,
            ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
            ratingBreakdown: [
              { rating: 5, label: '5 Stars', count: 3, percentage: 60 },
              { rating: 4, label: '4 Stars', count: 1, percentage: 20 },
              { rating: 3, label: '3 Stars', count: 0, percentage: 0 },
              { rating: 2, label: '2 Stars', count: 0, percentage: 0 },
              { rating: 1, label: '1 Star', count: 1, percentage: 20 },
            ],
          },
          reviews: [{ _id: id, rating: 5, note: 'Excellent work', reviewedAt: '2026-11-27T09:00:00.000Z', user: { _id: id, fullName: 'Jachi Ejiogu', displayImage: null } }],
        },
        liked: false,
        isCompared: false,
      },
    },
  },
  { path: '/business/fetch-user-business', method: 'get', tag: 'Business', summary: "Fetch all businesses belonging to the authenticated user" },
  { path: '/business/delete-business/{businessId}/image/{imageId}', method: 'delete', tag: 'Business', summary: 'Delete a business image' },
  { path: '/business/fetch-all-business', method: 'get', tag: 'Business', summary: 'Fetch all businesses', auth: false, queryParams: ['page', 'limit', 'search', 'userId'] },
  { path: '/business/delete-business/{businessId}', method: 'delete', tag: 'Business', summary: 'Delete a business' },
  { path: '/business/like-business/{businessId}', method: 'patch', tag: 'Business', summary: 'Like a business' },
  { path: '/business/unlike-business/{businessId}', method: 'patch', tag: 'Business', summary: 'Unlike a business' },
  { path: '/business/fetch-other-business-by-user/{userId}', method: 'get', tag: 'Business', summary: "Fetch all businesses belonging to a user", auth: false },
  { path: '/business/fetch-similar-business-by-user/{businessId}', method: 'get', tag: 'Business', summary: 'Fetch similar businesses', auth: false },
  {
    path: '/business/fetch-business-reviews/{businessId}',
    method: 'get',
    tag: 'Business',
    summary: 'Fetch paginated enriched business reviews (compatibility route)',
    description: 'Compatibility alias for GET /business/{businessId}/reviews. page defaults to 1, limit defaults to 10 and is capped at 50, and sortBy accepts newest or mostRelevant.',
    auth: false,
    queryParams: ['page', 'limit', 'sortBy'],
    responseExample: businessReviewsResponseExample,
  },
  {
    path: '/business/{businessId}/reviews',
    method: 'get',
    tag: 'Business',
    summary: 'Fetch the full review breakdown and paginated comments for a business',
    description: 'Returns all rating statistics calculated across the complete review set, plus only the requested page of enriched review comments. page defaults to 1, limit defaults to 10 and is capped at 50. sortBy accepts newest or mostRelevant; mostRelevant orders by helpful count and then newest.',
    auth: false,
    queryParams: ['page', 'limit', 'sortBy'],
    responseExample: businessReviewsResponseExample,
  },
  {
    path: '/reviews/{type}/{targetId}',
    method: 'get',
    tag: 'Reviews',
    summary: 'Fetch normalized review details and paginated comments for a user, expert, or material',
    description: 'Use type=user with a user id to retrieve reviews written about that user as a job owner; type=expert with a business id for business/service reviews; or type=material with a product id for material reviews. The response shape is consistent across all types. Material reviews return null for communication and recommendation statistics because those fields do not apply. page defaults to 1, limit defaults to 10 and is capped at 50. sortBy accepts newest or mostRelevant.',
    auth: false,
    queryParams: ['page', 'limit', 'sortBy'],
    responseExample: {
      message: 'success',
      data: {
        target: { type: 'expert', id: businessId, name: 'FlowMaster Plumbing Services', image: null, uniqueId: 'ABC123', expertType: 'Verified', services: ['Plumber'] },
        averageRating: 4.2,
        averageCommunicationRating: 4.6,
        recommendationPercentage: 80,
        totalReviews: 5,
        ratingDistribution: { 5: 3, 4: 1, 3: 0, 2: 0, 1: 1 },
        ratingBreakdown: [
          { rating: 5, label: '5 Stars', count: 3, percentage: 60 },
          { rating: 4, label: '4 Stars', count: 1, percentage: 20 },
          { rating: 3, label: '3 Stars', count: 0, percentage: 0 },
          { rating: 2, label: '2 Stars', count: 0, percentage: 0 },
          { rating: 1, label: '1 Star', count: 1, percentage: 20 },
        ],
        reviewSummary: { totalReviews: 5, averageRating: 4.2, averageCommunicationRating: 4.6, recommendationPercentage: 80 },
        reviews: [{ _id: id, rating: 5, comment: 'Excellent work and communication.', note: 'Excellent work and communication.', reviewedAt: '2026-11-27T09:00:00.000Z', helpfulCount: 2, user: { _id: id, fullName: 'John Smith', displayImage: null } }],
        pagination: { page: 1, limit: 10, total: 5, pages: 1, hasNextPage: false, hasPreviousPage: false },
        filters: { type: 'expert', sortBy: 'newest' },
      },
    },
  },
  { path: '/business/mark-helpul-review/{reviewId}', method: 'patch', tag: 'Business', summary: 'Mark a business review as helpful', auth: false, bodyExample: { isHelpful: true } },
  { path: '/business/mute-business/{businessId}', method: 'patch', tag: 'Business', summary: 'Mute or unmute a business' },
  { path: '/business/delete-business-item/{businessId}/{itemId}/{itemType}', method: 'delete', tag: 'Business', summary: 'Delete a business item or only its certification image', description: 'Use itemType=certificateImage to remove only the image while retaining the certification record. Other supported values are certificate, membership, insurance, and service.', responseExample: { message: 'success', data: { message: 'Certificate image removed successfully' } } },

  // Cart
  { path: '/cart/add-to-cart', method: 'post', tag: 'Cart', summary: 'Add a product to cart', bodyExample: { productId, quantity: 1 } },
  { path: '/cart/reduce-quantity/{productId}', method: 'patch', tag: 'Cart', summary: 'Reduce cart item quantity' },
  { path: '/cart/increase-quantity/{productId}', method: 'patch', tag: 'Cart', summary: 'Increase cart item quantity' },
  { path: '/cart/remove-from-cart/{productId}', method: 'patch', tag: 'Cart', summary: 'Remove a product from cart' },
  { path: '/cart/clear', method: 'delete', tag: 'Cart', summary: 'Clear the cart' },
  { path: '/cart/get-cart-items', method: 'get', tag: 'Cart', summary: 'Fetch cart items' },

  // Chat and notifications
  {
    path: '/chat/send-message/{receiverId}',
    method: 'post',
    tag: 'Chat',
    summary: 'Send a text, image, file, or audio message',
    description: 'Accepts multipart/form-data. Supply `content`, one or more `attachments`, or both. Attachments support images, PDF/documents/spreadsheets/text files, and browser audio recordings. Existing JSON clients may continue sending `{ "content": "..." }` when no attachment is required.',
    multipart: true,
    multipartFileField: 'attachments',
    multipartFileMaxCount: 10,
    bodyProperties: { content: { type: 'string', maxLength: 5000 } },
    bodyExample: { content: 'Hello, are you available?' },
    responseExample: { message: 'success', data: { _id: id, senderId: id, receiverId: id, chatId: id, content: 'Hello, are you available?', attachments: [], readAt: null, createdAt: '2026-11-17T10:00:00.000Z' } },
  },
  {
    path: '/chat/fetch-message/{userId}',
    method: 'get',
    tag: 'Chat',
    summary: 'Fetch paginated messages with another user',
    description: 'Messages are returned oldest-to-newest within each page. Page 1 contains the newest page of messages so older history can be prepended when subsequent pages are loaded.',
    queryParams: ['page', 'limit'],
    responseExample: { message: 'success', data: { chatId: id, participant: { _id: id, firstName: 'Jane', lastName: 'Doe', fullName: 'Jane Doe', userName: 'jane', displayImage: 'https://example.com/jane.jpg' }, messages: [], currentPage: 1, totalPages: 1, totalMessages: 0, limit: 20 } },
  },
  {
    path: '/chat/fetch-all-chat',
    method: 'get',
    tag: 'Chat',
    summary: 'Fetch the searchable, paginated inbox',
    queryParams: ['page', 'limit', 'search'],
    responseExample: { message: 'success', data: { conversations: [{ chatId: id, participant: { _id: id, fullName: 'Jane Doe', displayImage: 'https://example.com/jane.jpg' }, participants: [], lastMessage: { _id: id, content: 'Hello', readAt: null }, unreadCount: 1 }], unreadCount: 1, currentPage: 1, totalPages: 1, totalConversations: 1, limit: 20 } },
  },
  {
    path: '/chat/chats/{chatId}/read',
    method: 'patch',
    tag: 'Chat',
    summary: 'Mark all received messages in a conversation as read',
    description: 'Marks unread messages addressed to the authenticated user and emits the `messagesRead` Socket.IO event to the sender.',
    responseExample: { message: 'success', data: { chatId: id, markedCount: 2, messageIds: [id], readAt: '2026-11-17T10:05:00.000Z' } },
  },
  { path: '/notification/fetch-user-notification', method: 'get', tag: 'Notifications', summary: 'Fetch navigable user notifications', queryParams: ['page', 'limit'], responseExample: { message: 'success', data: { notifications: [{ _id: id, title: 'Job Application', message: 'Jane Doe applied to your job', type: 'job', level: 'info', resourceId: id, jobId: id, action: 'application_received', metadata: { jobId: id, applicationId: id }, target: { type: 'job', id, idField: 'jobId', action: 'application_received' }, isRead: false }], unreadCount: 1, totalPages: 1, currentPage: 1, totalNotifications: 1 } } },
  { path: '/notification/mark-as-read/{notificationId}', method: 'patch', tag: 'Notifications', summary: 'Mark a notification as read' },
  { path: '/notification/clear-notification/{notificationId}', method: 'delete', tag: 'Notifications', summary: 'Delete a notification' },

  // Products/materials
  { path: '/material/create-product', method: 'post', tag: 'Materials', summary: 'Create a product', multipart: true },
  { path: '/material/fetch-product/{productId}', method: 'get', tag: 'Materials', summary: 'Fetch a product', auth: false },
  { path: '/material/update-product/{productId}', method: 'patch', tag: 'Materials', summary: 'Update a product', multipart: true },
  { path: '/material/fetch-all-products', method: 'get', tag: 'Materials', summary: 'Fetch all products', auth: false, queryParams: ['page', 'limit', 'search', 'category'] },
  { path: '/material/delete-product/{productId}', method: 'delete', tag: 'Materials', summary: 'Delete a product' },
  { path: '/material/delete-product/{productId}/image/{imageId}', method: 'delete', tag: 'Materials', summary: 'Delete a product image' },
  { path: '/material/fetch-user-products', method: 'get', tag: 'Materials', summary: "Fetch the authenticated user's products", queryParams: ['page', 'limit'] },
  { path: '/material/like-product/{productId}', method: 'get', tag: 'Materials', summary: 'Like a product' },
  { path: '/material/unlike-product/{productId}', method: 'get', tag: 'Materials', summary: 'Unlike a product' },
  { path: '/material/fetch-liked-products', method: 'get', tag: 'Materials', summary: 'Fetch liked products', queryParams: ['page', 'limit'] },
  { path: '/material/add-review', method: 'post', tag: 'Materials', summary: 'Review a product', bodyExample: { productId, rating: 5, comment: 'Excellent product' } },
  { path: '/material/pay-for-product', method: 'post', tag: 'Materials', summary: 'Pay for products', bodyExample: { paymentMethod: 'Card', currency: 'NGN', redirectUrl: 'https://example.com/payment/callback' } },
  { path: '/material/add-product-discount/{productId}', method: 'patch', tag: 'Materials', summary: 'Add a product discount', bodyExample: { discount: 10 } },
  { path: '/material/fetch-similar-products/{productId}', method: 'get', tag: 'Materials', summary: 'Fetch similar products', auth: false },
  { path: '/material/fetch-other-products-by-user/{userId}', method: 'get', tag: 'Materials', summary: "Fetch a user's other products", auth: false },
  { path: '/material/fetch-product-reviews/{productId}', method: 'get', tag: 'Materials', summary: 'Fetch product reviews', auth: false, queryParams: ['page', 'limit', 'sortBy'] },
  { path: '/material/flag-product/{productId}', method: 'post', tag: 'Materials', summary: 'Flag a product', bodyExample: { reason: 'Misleading listing' }, successStatus: '200' },
  { path: '/material/unflag-product/{productId}', method: 'patch', tag: 'Materials', summary: 'Remove a product flag' },
  {
    path: '/material/review/{reviewId}/helpful',
    method: 'post',
    tag: 'Materials',
    summary: 'Toggle product review helpful status',
    description: 'Pass isHelpful=true to toggle a helpful vote or isHelpful=false to toggle a not-helpful vote. Selecting one removes the opposite vote, and selecting the same one again removes that vote.',
    queryParams: ['isHelpful'],
    successStatus: '200',
    responseExample: { message: 'success', data: { helpfulCount: 3, notHelpfulCount: 0, isHelpful: true, isNotHelpful: false } },
  },

  // Transactions not covered by the detailed transaction section
  { path: '/transaction/fetch-single-transaction/{transactionId}', method: 'get', tag: 'Transactions', summary: 'Fetch a transaction (admin)' },
  { path: '/transaction/fetch-all-transactions-by-status', method: 'get', tag: 'Transactions', summary: 'Fetch transactions by status (admin)', queryParams: ['status', 'page', 'limit'] },
  { path: '/transaction/verify-paystack-payment/{reference}', method: 'get', tag: 'Transactions', summary: 'Verify or reconcile a Paystack payment after redirect', auth: false },
  { path: '/transaction/fetch-user-earning', method: 'get', tag: 'Transactions', summary: 'Fetch user earnings' },
  { path: '/transaction/fetch-vat', method: 'get', tag: 'Transactions', summary: 'Fetch the current VAT rate', auth: false },

  // User Reports and Insights
  {
    path: '/reports',
    method: 'get',
    tag: 'Reports',
    summary: 'Fetch the complete user Reports and Insights dashboard',
    description: 'Returns Jobs, Applications, Finance, Trade, Insights, promotion duration, click tracking, and target progress for one validated date range and currency. Use year/month, a named range, or startDate/endDate.',
    queryParams: ['year', 'month', 'range', 'startDate', 'endDate', 'currency'],
    responseExample: { message: 'success', data: { filters: { year: 2026, month: 4, range: 'month', currency: 'NGN', label: '1 Apr 2026 - 30 Apr 2026' }, jobs: { total: 13, active: 8, pending: 3, completed: 2, overdue: 0 }, applications: { applicants: { total: 800, hired: 3, rehired: 2, flagged: 0 }, myApplications: { total: 10, hired: 2, rehired: 1, flagged: 0 } }, finance: { currency: 'NGN', earnings: { total: 150000, categories: { jobs: 85000, materials: 35000, referrals: 30000, others: 0 } }, expenses: { total: 150000, categories: { jobs: 85000, materials: 35000, promotions: 30000, others: 0 } } }, trade: { orders: { total: 19, completed: 14, pending: 2, cancelled: 2, returned: 1 }, sales: { total: 49, completed: 40, ongoing: 5, cancelled: 2, returned: 2 } }, insights: { overview: { impressions: 8, reach: 8, saves: 3, shares: 2, clicks: 8, contacts: 2 }, promotionDuration: { totalDays: 30, daysRemaining: 7 }, targets: { configured: true, progress: { overall: 18 } } } } },
  },
  { path: '/reports/export', method: 'get', tag: 'Reports', summary: 'Download the filtered user report as CSV', description: 'Uses the same year, month, range, startDate, endDate and currency filters as GET /reports and streams a UTF-8 CSV attachment.', queryParams: ['year', 'month', 'range', 'startDate', 'endDate', 'currency'] },
  { path: '/reports/targets', method: 'get', tag: 'Reports', summary: 'Fetch target goals, actual values, and progress', queryParams: ['year', 'month', 'range', 'startDate', 'endDate', 'currency'] },
  { path: '/reports/targets', method: 'put', tag: 'Reports', summary: 'Create or update a monthly or yearly report target', description: 'Upserts the target for the authenticated user, duration, period, and currency so editing does not create duplicates.', bodyExample: { duration: 'monthly', year: 2026, month: 4, currency: 'NGN', job: 2, amount: 150000, referrals: 15, invites: 24 }, successStatus: '200' },
  { path: '/reports/events', method: 'post', tag: 'Reports', summary: 'Record a report impression, click, share, or contact action', description: 'Publicly callable with optional bearer auth. For job, material, and business resources, ownership is resolved server-side from resourceId. For profile events, subjectUserId is required.', auth: false, bodyExample: { type: 'impression', resourceType: 'job', resourceId: id } },

  // Private expert, targets, and subscriptions
  { path: '/expert/create-private-expert', method: 'post', tag: 'Private Experts', summary: 'Create a private expert request', description: 'Creates a private expert request. level is required and uses the same one-to-four expert levels as user and job profiles. An optional supporting image/file can be uploaded in the image field.', auth: false, multipart: true, requiredBodyFields: ['fullName', 'phoneNumber', 'email', 'level'], bodyProperties: { fullName: { type: 'string' }, phoneNumber: { type: 'string' }, email: { type: 'string', format: 'email' }, typeOfExpert: { type: 'string' }, level: { type: 'string', enum: ['one', 'two', 'three', 'four'] }, details: { type: 'string' }, location: { type: 'string' }, availability: { type: 'array', items: { type: 'object', properties: { time: { type: 'string' }, date: { type: 'string', format: 'date' } } } }, image: { type: 'string', format: 'binary' } }, bodyExample: { fullName: 'Jane Doe', phoneNumber: '+2348012345678', email: 'jane@example.com', typeOfExpert: 'Electrician', level: 'three', details: 'Residential rewiring and inspection', location: 'Lekki, Lagos', availability: [{ time: '10:00', date: '2026-12-01' }] }, responseExample: { message: 'success', data: { _id: id, fullName: 'Jane Doe', phoneNumber: '+2348012345678', email: 'jane@example.com', typeOfExpert: 'Electrician', level: 'three', details: 'Residential rewiring and inspection', location: 'Lekki, Lagos', availability: [{ time: '10:00', date: '2026-12-01T00:00:00.000Z' }], createdAt: '2026-11-27T10:00:00.000Z' } } },
  { path: '/target/create-target', method: 'post', tag: 'Targets', summary: 'Create a performance target', bodyExample: { name: 'Monthly revenue', target: 500000 } },
  { path: '/target/fetch-target-metrics', method: 'get', tag: 'Targets', summary: 'Fetch target metrics' },
  { path: '/subscription/get-user-subscription', method: 'get', tag: 'Subscriptions', summary: 'Fetch the active user subscription' },
  { path: '/subscription/get-all-user-subscriptions', method: 'get', tag: 'Subscriptions', summary: 'Fetch user subscription history' },
  { path: '/subscription/subscribe-plan', method: 'post', tag: 'Subscriptions', summary: 'Subscribe to a plan', bodyExample: { planId: id, paymentMethod: 'Card', currency: 'NGN', redirectUrl: 'https://example.com/payment/callback' } },
  { path: '/subscription/create-plan', method: 'post', tag: 'Subscriptions', summary: 'Create a subscription plan (admin)', bodyExample: { name: 'Premium', price: 10000, currency: 'NGN' } },
  { path: '/subscription/get-plans', method: 'get', tag: 'Subscriptions', summary: 'Fetch monthly or yearly subscription plans (defaults to monthly)', auth: false, queryParams: ['duration'] },
  { path: '/subscription/promote/{id}', method: 'post', tag: 'Subscriptions', summary: 'Create a job, expert, or material promotion', description: 'id is the job, business/expert, or material product id. The authenticated user must own it. The recommended payload is type plus duration; duration must be 7, 14, or 30 days. target defaults to anybody. service and product remain accepted as legacy aliases for expert and material. The server calculates dates and price from the configured cost per day. The returned promotion remains inactive and paymentStatus=pending until paid.', bodyExample: { type: 'material', duration: 14 }, successStatus: '200', responseExample: { message: 'success', data: { _id: id, type: 'material', productId, target: 'anybody', durationDays: 14, costPerDay: 5, cost: 70, clicks: 0, paymentStatus: 'pending', isActive: false, startDate: '2026-11-27T10:00:00.000Z', endDate: '2026-12-11T10:00:00.000Z' } } },
  { path: '/subscription/promotions/{promotionId}/pay', method: 'post', tag: 'Subscriptions', summary: 'Pay for and activate a promotion', description: 'Wallet payment debits the matching currency wallet and activates the promotion immediately. Card currently supports NGN through Paystack and returns paymentLink. After Paystack checkout, call GET /transaction/verify-paystack-payment/{reference}; the webhook also completes and activates the promotion.', bodyExample: { paymentMethod: 'Card', currency: 'NGN', redirectUrl: 'https://emilist-v2.vercel.app/dashboard/promotions/payment-complete' }, responseExample: { message: 'success', data: { paymentLink: 'https://checkout.paystack.com/example', transaction: { _id: id, promotionId: id, serviceType: 'Promotion', paymentMethod: 'Card', currency: 'NGN', status: 'pending', reference: 'PS-PROMO-1795773600000-abc123', amount: 70 }, promotion: { _id: id, type: 'material', paymentStatus: 'pending', isActive: false } } } },

  // Orders
  { path: '/orders', method: 'get', tag: 'Orders', summary: 'Fetch my orders', description: 'Every order includes currency and deliveryStatusUpdatedAt, the timestamp when its current deliveryStatus was activated. A delivered order also includes deliveryImage as uploaded proof.', queryParams: ['page', 'limit', 'status', 'search'], responseExample: { message: 'success', data: { orders: [{ _id: id, currency: 'NGN', deliveryStatus: 'delivered', deliveryStatusUpdatedAt: '2026-11-24T09:30:00.000Z', deliveredAt: '2026-11-24T09:30:00.000Z', deliveryImage: 'https://res.cloudinary.com/emilist/image/upload/delivery.jpg' }], pagination: { total: 1, currentPage: 1, totalPages: 1, hasNext: false, hasPrevious: false } } } },
  { path: '/orders/sales', method: 'get', tag: 'Orders', summary: "Fetch the authenticated seller's material sales", description: 'Returns one row per seller-owned product line. Every row includes deliveryStatusUpdatedAt for the current state and deliveryImage when delivery proof has been uploaded, plus the product snapshot, buyer, pricing, timeline, latestStep, and allowedDeliveryStatusUpdates.', queryParams: ['page', 'limit', 'sortBy', 'status', 'paymentStatus', 'search'], responseExample: { message: 'success', data: { sales: [{ saleId: id, orderId: id, orderNumber: id, orderDate: '2026-02-17T10:00:00.000Z', quantity: 15, quantityMetric: 'bags', paymentStatus: 'paid', deliveryStatus: 'outForDelivery', deliveryStatusUpdatedAt: '2026-02-18T09:00:00.000Z', deliveryDate: '2026-02-19T00:00:00.000Z', deliveredAt: null, deliveryImage: null, receivedAt: null, deliveryAddress: '12 Sample Close, Yaba, Lagos', product: { id: productId, name: 'Cement', brand: 'Dangote', category: 'Building Materials', thumbnail: 'https://example.com/cement.jpg', unitPrice: 9000 }, pricing: { currency: 'NGN', subtotalAmount: 135000, discountAmount: 0, taxAmount: 0, totalAmount: 135000 }, buyer: { id, name: 'Ada Okafor', email: 'ada.okafor@example.com', phone: '+2348012345678', image: null }, latestStep: { status: 'outForDelivery', label: 'Out for delivery', isCompleted: true, isCurrent: true, activatedAt: '2026-02-18T09:00:00.000Z', updatedBy: 'seller' }, orderSteps: [{ status: 'orderConfirmed', label: 'Order confirmed', responsibleParty: 'system', isCompleted: true, isCurrent: false, activatedAt: '2026-02-17T10:00:00.000Z' }, { status: 'outForDelivery', label: 'Out for delivery', responsibleParty: 'seller', isCompleted: true, isCurrent: true, activatedAt: '2026-02-18T09:00:00.000Z' }, { status: 'delivered', label: 'Delivered', responsibleParty: 'seller', isCompleted: false, isCurrent: false }, { status: 'received', label: 'Received', responsibleParty: 'buyer', isCompleted: false, isCurrent: false }], allowedDeliveryStatusUpdates: ['delivered'] }], pagination: { total: 1, currentPage: 1, pageSize: 10, totalPages: 1, hasNextPage: false, hasPreviousPage: false }, filters: { sortBy: 'latest', status: null, paymentStatus: null, search: null } } } },
  { path: '/orders/bulk-cancel', method: 'post', tag: 'Orders', summary: 'Cancel multiple orders', bodyExample: { orderIds: [id], reason: 'No longer needed' }, successStatus: '200' },
  { path: '/orders/{id}', method: 'get', tag: 'Orders', summary: 'Fetch an order with its complete delivery timeline', description: 'Available to the buyer and sellers whose materials are included in the order. orderSteps always contains the standard steps. Reached steps include activatedAt; future steps intentionally omit it. allowedDeliveryStatusUpdates tells the current frontend user which transition button to display.', responseExample: { message: 'success', data: { _id: id, viewerRole: 'seller', deliveryStatus: 'outForDelivery', paymentStatus: 'paid', allowedDeliveryStatusUpdates: ['delivered'], orderSteps: [{ status: 'orderConfirmed', label: 'Order confirmed', responsibleParty: 'system', isCompleted: true, isCurrent: false, activatedAt: '2026-11-20T09:00:00.000Z', updatedBy: 'system' }, { status: 'outForDelivery', label: 'Out for delivery', responsibleParty: 'seller', isCompleted: true, isCurrent: true, activatedAt: '2026-11-20T12:00:00.000Z', updatedBy: 'seller' }, { status: 'delivered', label: 'Delivered', responsibleParty: 'seller', isCompleted: false, isCurrent: false }] } } },
  { path: '/orders/{id}/status', method: 'patch', tag: 'Orders', summary: 'Advance an order to the next delivery step', description: 'Send multipart/form-data. The seller moves a paid order from orderConfirmed to outForDelivery, then from outForDelivery to delivered with proof. The buyer moves delivered to received, which completes the order. When status is delivered, deliveryImage is required and must be an uploaded JPG, PNG, or WEBP image of at most 10 MB; URL strings are rejected.', multipart: true, requiredBodyFields: ['status'], bodyProperties: { status: { type: 'string', enum: ['outForDelivery', 'delivered', 'received'] }, note: { type: 'string', maxLength: 500 }, deliveryImage: { type: 'string', format: 'binary', description: 'Required only when the seller sets status to delivered.' } }, bodyExample: { status: 'delivered', note: 'Order delivered to the provided address' }, successStatus: '200', responseExample: { message: 'success', data: { _id: id, viewerRole: 'seller', deliveryStatus: 'delivered', deliveryStatusUpdatedAt: '2026-11-24T09:30:00.000Z', deliveredAt: '2026-11-24T09:30:00.000Z', deliveryImage: 'https://res.cloudinary.com/emilist/image/upload/delivery.jpg', allowedDeliveryStatusUpdates: [], orderSteps: [{ status: 'orderConfirmed', label: 'Order confirmed', responsibleParty: 'system', isCompleted: true, isCurrent: false, activatedAt: '2026-11-20T09:00:00.000Z' }, { status: 'outForDelivery', label: 'Out for delivery', responsibleParty: 'seller', isCompleted: true, isCurrent: false, activatedAt: '2026-11-20T12:00:00.000Z', updatedBy: 'seller' }, { status: 'delivered', label: 'Delivered', responsibleParty: 'seller', isCompleted: true, isCurrent: true, activatedAt: '2026-11-24T09:30:00.000Z', imageUrl: 'https://res.cloudinary.com/emilist/image/upload/delivery.jpg', updatedBy: 'seller', updatedByUserId: id }, { status: 'received', label: 'Received', responsibleParty: 'buyer', isCompleted: false, isCurrent: false }] } } },
  { path: '/orders/{id}/cancel', method: 'post', tag: 'Orders', summary: 'Cancel an order', bodyExample: { reason: 'No longer needed' }, successStatus: '200' },
  { path: '/orders/{id}/return', method: 'post', tag: 'Orders', summary: 'Request an order return', bodyExample: { reason: 'Item was damaged' }, successStatus: '200' },
  { path: '/orders/{id}/reorder', method: 'post', tag: 'Orders', summary: 'Reorder an order' },
  { path: '/orders/{id}/rate-merchant', method: 'post', tag: 'Orders', summary: 'Rate an order merchant', bodyExample: { rating: 5, comment: 'Excellent service' }, successStatus: '200' },
  { path: '/orders/{id}/track', method: 'get', tag: 'Orders', summary: 'Track an order', description: 'Returns the same normalized orderSteps timeline used by the order-detail endpoint. timeline is retained as a backwards-compatible alias of orderSteps and contains the same entries.', responseExample: { message: 'success', data: { deliveryStatus: 'outForDelivery', deliveryDate: null, deliveredAt: null, viewerRole: 'seller', allowedDeliveryStatusUpdates: ['delivered'], orderSteps: [{ status: 'orderConfirmed', label: 'Order confirmed', responsibleParty: 'system', isCompleted: true, isCurrent: false, activatedAt: '2026-11-20T09:00:00.000Z' }, { status: 'outForDelivery', label: 'Out for delivery', responsibleParty: 'seller', isCompleted: true, isCurrent: true, activatedAt: '2026-11-20T12:00:00.000Z', updatedBy: 'seller' }, { status: 'delivered', label: 'Delivered', responsibleParty: 'seller', isCompleted: false, isCurrent: false }], timeline: [{ status: 'orderConfirmed', label: 'Order confirmed', isCompleted: true, activatedAt: '2026-11-20T09:00:00.000Z' }, { status: 'outForDelivery', label: 'Out for delivery', isCompleted: true, activatedAt: '2026-11-20T12:00:00.000Z' }, { status: 'delivered', label: 'Delivered', isCompleted: false }] } } },

  // Administration
  { path: '/admin/dashboard', method: 'get', tag: 'Admin', summary: 'Fetch admin dashboard' },
  { path: '/admin/reports', method: 'get', tag: 'new-admin', summary: 'Fetch report charts for churn, acquisition, jobs, active users, material sales, and subscriptions', queryParams: ['startDate', 'endDate'] },
  { path: '/admin/reports/export', method: 'post', tag: 'new-admin', summary: 'Download a selected report as PDF, CSV, or Markdown', bodyExample: { report: 'job_success', startDate: '2026-10-01', endDate: '2026-10-31', format: 'pdf' }, successStatus: '200' },
  { path: '/admin/settings', method: 'get', tag: 'new-admin', summary: 'Fetch platform settings, subscription plans, spotlight candidates, weekly top-five artisan and merchant rankings, and admin role rows', description: 'weeklyTop covers the current Monday-to-Monday calendar week. Artisans rank by completed jobs updated during the week, with ties broken by user ID. Merchants rank by completed paid orders, then units sold, with ties broken by user ID. Each list is limited to five and includes its ranking counts.', queryParams: ['search'] },
  { path: '/admin/settings/platform', method: 'patch', tag: 'new-admin', summary: 'Update any editable platform configuration value (super admin)', bodyExample: { vat: 7.5, platformCommissionPercent: 5, withdrawalCurrency: 'NGN', minimumWithdrawalAmount: 2000, maximumWithdrawalAmount: 5000000, minimumDepositAmount: 1000, costPerClick: 1, costPerDay: 5, certificateVerificationPrice: 10, userVerificationPrice: 20, businessVerificationPrice: 30, email: 'support@emilist.com' } },
  { path: '/admin/settings/subscriptions', method: 'patch', tag: 'new-admin', summary: 'Update subscription prices and availability (super admin)', bodyExample: { plans: [{ name: 'Basic', price: 0, isActive: false }, { name: 'Silver', price: 24000, isActive: true }] } },
  { path: '/admin/settings/spotlight', method: 'put', tag: 'new-admin', summary: 'Publish the expert and merchant of the week (super admin)', bodyExample: { expertUserId: id, merchantUserId: id } },
  { path: '/admin/current-user', method: 'get', tag: 'new-admin', summary: 'Fetch the currently authenticated admin for frontend session hydration', description: 'Returns only safe administrator identity, role, permissions, account, onboarding, and MFA state. Passwords, password history, invitation/reset tokens, and the MFA secret are never returned.', responseExample: { message: 'success', data: { id, fullName: 'Ayodeji Agboola E.', email: 'ayodeji@emilist.com', mobile: '+2348012345678', profileImage: null, department: 'Product', jobTitle: 'Product Designer', permissions: [], role: 'admin', status: 'Active', onboardingStatus: 'active', isEmailVerified: true, mfaEnabled: true, mfaVerifiedAt: '2026-11-19T08:00:00.000Z', lastLoginAt: '2026-11-19T08:00:00.000Z' } } },
  { path: '/admin/profile', method: 'get', tag: 'new-admin', summary: 'Fetch the signed-in admin profile and paginated activity log (defaults to the last 24 hours)', queryParams: ['page', 'limit', 'hours'] },
  { path: '/admin/profile', method: 'patch', tag: 'new-admin', summary: 'Update the signed-in admin profile', multipart: true, bodyExample: { fullName: 'Ayodeji Agboola E.', mobile: '+2348012345678', department: 'Product', jobTitle: 'Product Designer' } },
  { path: '/admin/users', method: 'get', tag: 'Admin', summary: 'Fetch users', queryParams: ['page', 'limit', 'search', 'status'] },
  { path: '/admin/verify-user', method: 'patch', tag: 'Admin', summary: 'Verify a user', bodyExample: { userId: id, isVerified: true } },
  { path: '/admin/fetch-userDetails/{userId}', method: 'get', tag: 'Admin', summary: 'Fetch user details' },
  { path: '/admin/suspend-user/{userId}', method: 'patch', tag: 'Admin', summary: 'Suspend or activate a user', bodyExample: { status: 'suspended' } },
  { path: '/admin/add-user', method: 'post', tag: 'Admin', summary: 'Create a user', bodyExample: { userName: 'jane', email: 'jane@example.com', password: 'Password123!' } },
  { path: '/admin/fetch-jobs', method: 'get', tag: 'Admin', summary: 'Fetch all jobs', queryParams: ['page', 'limit', 'search', 'status'] },
  { path: '/admin/fetch-job/{jobId}', method: 'get', tag: 'Admin', summary: 'Fetch a job' },
  { path: '/admin/create-job', method: 'post', tag: 'Admin', summary: 'Create a job', multipart: true },
  { path: '/admin/fetch-all-materials', method: 'get', tag: 'Admin', summary: 'Fetch all materials', queryParams: ['page', 'limit', 'search'] },
  { path: '/admin/fetch-material/{materialId}', method: 'get', tag: 'Admin', summary: 'Fetch a material' },
  { path: '/admin/fetch-all-transactions', method: 'get', tag: 'Admin', summary: 'Fetch all transactions', queryParams: ['page', 'limit', 'status'] },
  { path: '/admin/fetch-transaction/{transactionId}', method: 'get', tag: 'Admin', summary: 'Fetch a transaction' },
  { path: '/admin/fetch-all-subscriptions', method: 'get', tag: 'Admin', summary: 'Fetch all subscriptions', queryParams: ['page', 'limit'] },
  { path: '/admin/update-vat', method: 'patch', tag: 'Admin', summary: 'Update VAT', bodyExample: { vat: 7.5 } },
  { path: '/admin/verify-bank-transfer', method: 'post', tag: 'Admin', summary: 'Approve or decline bank-transfer wallet funding', bodyExample: { transactionId: id, status: 'Approved' }, successStatus: '200' },
  { path: '/admin/fetch-private-experts', method: 'get', tag: 'Admin', summary: 'Fetch private experts', queryParams: ['page', 'limit', 'search'] },
  { path: '/admin/fetch-private-expert/{id}', method: 'get', tag: 'Admin', summary: 'Fetch a private expert' },
  { path: '/admin/update-job-payment/{jobId}', method: 'patch', tag: 'Admin', summary: 'Settle a confirmed job payment and credit the artisan wallet', bodyExample: { status: 'paid', milestoneId: id } },
  { path: '/admin/add-category', method: 'post', tag: 'Admin', summary: 'Create a category', bodyExample: { name: 'Plumbing' } },
  { path: '/admin/fetch-category/{id}', method: 'get', tag: 'Admin', summary: 'Fetch a category', auth: false },
  { path: '/admin/delete-category/{id}', method: 'delete', tag: 'Admin', summary: 'Delete a category' },
  { path: '/admin/fetch-all-categories', method: 'get', tag: 'Admin', summary: 'Fetch all categories', auth: false },
  { path: '/admin/fetch-user-account-details/{userId}', method: 'get', tag: 'Admin', summary: 'Fetch user account details' },
  { path: '/admin/fetch-user-subscriptions/{userId}', method: 'get', tag: 'Admin', summary: 'Fetch user subscriptions' },
  { path: '/admin/fetch-all-verifications', method: 'get', tag: 'Admin', summary: 'Fetch verification requests', queryParams: ['page', 'limit', 'status'] },
  { path: '/admin/create-admin', method: 'post', tag: 'new-admin', summary: 'Invite an administrator (super admin)', bodyExample: { firstName: 'Jane', lastName: 'Doe', email: 'jane@emilist.com', mobile: '+2348012345678', department: 'Operations', jobTitle: 'Growth Manager', role: 'admin' } },
  { path: '/admin/onboarding/invitation/{token}', method: 'get', tag: 'new-admin', summary: 'Inspect an admin invitation and determine the next onboarding step', auth: false },
  { path: '/admin/onboarding/password', method: 'post', tag: 'new-admin', summary: 'Create the invited admin password and begin authenticator setup', auth: false, bodyExample: { token: 'INVITATION_TOKEN', password: 'StrongPassword1!', confirmPassword: 'StrongPassword1!' }, successStatus: '200' },
  { path: '/admin/onboarding/authenticator/setup', method: 'post', tag: 'new-admin', summary: 'Resume authenticator enrollment for an accepted invitation', auth: false, bodyExample: { token: 'INVITATION_TOKEN' }, successStatus: '200' },
  { path: '/admin/onboarding/authenticator/activate', method: 'post', tag: 'new-admin', summary: 'Verify the authenticator code, activate the account, and sign in', auth: false, bodyExample: { token: 'INVITATION_TOKEN', code: '123456' }, successStatus: '200' },
  { path: '/admin/login', method: 'post', tag: 'new-admin', summary: 'Verify admin credentials and issue an MFA challenge', auth: false, bodyExample: { email: 'admin@example.com', password: 'Password123!' }, successStatus: '200' },
  { path: '/admin/login/mfa', method: 'post', tag: 'new-admin', summary: 'Complete admin sign-in with an authenticator code', auth: false, bodyExample: { challengeToken: 'SHORT_LIVED_CHALLENGE_TOKEN', code: '123456' }, successStatus: '200' },
  { path: '/admin/login/mfa/enroll', method: 'post', tag: 'new-admin', summary: 'Enroll a legacy admin in mandatory MFA and complete sign-in', auth: false, bodyExample: { enrollmentToken: 'SHORT_LIVED_ENROLLMENT_TOKEN', code: '123456' }, successStatus: '200' },
  { path: '/admin/change-status-admin', method: 'patch', tag: 'Admin', summary: 'Change administrator status (super admin)', bodyExample: { adminId: id, status: 'deactivated' } },
  { path: '/admin/password-reset/request', method: 'post', tag: 'new-admin', summary: 'Email a one-time 30-minute admin password reset link', auth: false, bodyExample: { email: 'admin@example.com' }, successStatus: '200' },
  { path: '/admin/password-reset/{token}', method: 'get', tag: 'new-admin', summary: 'Inspect a password reset link and load safe admin context', auth: false },
  { path: '/admin/password-reset/verify-authenticator', method: 'post', tag: 'new-admin', summary: 'Verify MFA before allowing an admin password reset', auth: false, bodyExample: { token: 'ONE_TIME_EMAIL_TOKEN', code: '123456' }, successStatus: '200' },
  { path: '/admin/password-reset/complete', method: 'post', tag: 'new-admin', summary: 'Set a new non-reused admin password', auth: false, bodyExample: { authorizationToken: 'MFA_VERIFIED_TOKEN', password: 'NewPassword123!', confirmPassword: 'NewPassword123!' }, successStatus: '200' },
  { path: '/admin/forgot-password', method: 'patch', tag: 'new-admin', summary: 'Compatibility alias: email a one-time admin reset link', auth: false, bodyExample: { email: 'admin@example.com' } },
  { path: '/admin/password-reset', method: 'patch', tag: 'new-admin', summary: 'Compatibility alias: complete an MFA-authorized password reset', auth: false, bodyExample: { authorizationToken: 'MFA_VERIFIED_TOKEN', password: 'NewPassword123!', confirmPassword: 'NewPassword123!' } },
  { path: '/admin/fetch-admins', method: 'get', tag: 'Admin', summary: 'Fetch administrators (super admin)', queryParams: ['page', 'limit', 'search'] },
  { path: '/admin/overview', method: 'get', tag: 'new-admin', summary: 'Fetch the range-aware operational overview dashboard', queryParams: ['range'] },
  { path: '/admin/jobs/summary', method: 'get', tag: 'new-admin', summary: 'Fetch active, applicant, overdue, paused, and completed job totals' },
  { path: '/admin/jobs', method: 'get', tag: 'new-admin', summary: 'Search and filter the admin jobs table', queryParams: ['page', 'limit', 'search', 'status'] },
  { path: '/admin/jobs/{jobId}/details', method: 'get', tag: 'new-admin', summary: 'Fetch the admin Job Details tab including owner, expert, media, and milestones' },
  { path: '/admin/jobs/{jobId}/applicants', method: 'get', tag: 'new-admin', summary: 'Fetch applicants, expert profiles, ratings, and the hired application', queryParams: ['page', 'limit', 'status'] },
  { path: '/admin/jobs/{jobId}/invoices', method: 'get', tag: 'new-admin', summary: 'Fetch milestone and additional invoice cards and invoice totals' },
  { path: '/admin/jobs/{jobId}/invoices/{invoiceId}/download', method: 'get', tag: 'new-admin', summary: 'Download an admin-view job invoice as a PDF' },
  { path: '/admin/jobs/{jobId}/payments', method: 'get', tag: 'new-admin', summary: 'Fetch job payment rows, completed/upcoming values, and payment totals' },
  { path: '/admin/jobs/{jobId}/payments/{paymentId}/receipt', method: 'get', tag: 'new-admin', summary: 'Download or print a job payment receipt as a PDF' },
  { path: '/admin/jobs/{jobId}/actions', method: 'post', tag: 'new-admin', summary: 'Apply a state-valid audited job action', bodyExample: { action: 'pause', reason: 'Paused while reported work is reviewed' }, successStatus: '200' },
  { path: '/admin/support-requests/summary', method: 'get', tag: 'new-admin', summary: 'Fetch support dashboard cards and their current-versus-previous seven-day trends', responseExample: { message: 'success', data: { ticketCount: 12, unassignedTickets: 3, highPriorityTickets: 2, overdueTickets: 1, pendingTickets: 4, averageResolution: { seconds: 3900, hours: 1, minutes: 5, resolvedInPeriod: 5, period: '7d' }, slaHours: 24, cards: { totalTickets: { key: 'totalTickets', title: 'Total Tickets', value: 12, displayValue: '12', description: 'All support requests', trend: { percentage: 50, signedPercentage: 50, direction: 'up', isImprovement: false, comparison: 'previous_7_days', currentPeriodValue: 6, previousPeriodValue: 4 } }, unassignedTickets: { key: 'unassignedTickets', title: 'Unassigned Tickets', value: 3, displayValue: '3', description: 'Open tickets with no admin or team assigned' }, highPriorityTickets: { key: 'highPriorityTickets', title: 'High Priority Tickets', value: 2, displayValue: '2', description: 'Unresolved high, critical, or urgent tickets' }, overdueTickets: { key: 'overdueTickets', title: 'Overdue Tickets', value: 1, displayValue: '1', description: 'Unresolved tickets older than the 24-hour SLA' }, awaitingCustomerResponse: { key: 'awaitingCustomerResponse', title: 'Awaiting Customer Response', value: 4, displayValue: '4', description: 'Tickets currently waiting for a customer reply' }, averageResolutionTime: { key: 'averageResolutionTime', title: 'Average Resolution Time', value: 3900, displayValue: '1h 5m', unit: 'seconds', resolvedInPeriod: 5 } } } } },
  { path: '/admin/support-requests/assignees', method: 'get', tag: 'new-admin', summary: 'Fetch active admins and support teams for assignment controls' },
  { path: '/admin/support-requests', method: 'get', tag: 'new-admin', summary: 'Search and filter support tickets by status, priority, category, assignee, and team', description: 'cards and counts contain global dashboard metrics. Every card includes a display-ready value and seven-day trend metadata. pagination.total is the number matching the current filters/search and may therefore be smaller than counts.total.', queryParams: ['page', 'limit', 'search', 'status', 'priority', 'category', 'assignedAdminId', 'team'], responseExample: { message: 'success', data: { requests: [{ _id: id, ticketCode: 'TKT-D323BB', subject: 'Wallet funding', category: 'financial', priority: 'critical', status: 'open', displayStatus: 'overdue', isOverdue: true, queueSeconds: 376774 }], cards: { totalTickets: { key: 'totalTickets', title: 'Total Tickets', value: 12, displayValue: '12', description: 'All support requests', trend: { percentage: 50, signedPercentage: 50, direction: 'up', isImprovement: false, comparison: 'previous_7_days', currentPeriodValue: 6, previousPeriodValue: 4 } }, unassignedTickets: { key: 'unassignedTickets', title: 'Unassigned Tickets', value: 3, displayValue: '3' }, highPriorityTickets: { key: 'highPriorityTickets', title: 'High Priority Tickets', value: 2, displayValue: '2' }, overdueTickets: { key: 'overdueTickets', title: 'Overdue Tickets', value: 1, displayValue: '1' }, awaitingCustomerResponse: { key: 'awaitingCustomerResponse', title: 'Awaiting Customer Response', value: 4, displayValue: '4' }, averageResolutionTime: { key: 'averageResolutionTime', title: 'Average Resolution Time', value: 3900, displayValue: '1h 5m', unit: 'seconds', resolvedInPeriod: 5 } }, counts: { total: 12, open: 4, inProgress: 2, pendingCustomer: 1, pendingResolution: 1, resolved: 4, overdue: 2 }, pagination: { page: 1, limit: 10, total: 1, pages: 1 } } } },
  { path: '/admin/support-requests/{requestId}', method: 'get', tag: 'new-admin', summary: 'Open ticket details, requester, linked record, conversation, attachments, private notes, and history' },
  { path: '/admin/support-requests/{requestId}/assignment', method: 'patch', tag: 'new-admin', summary: 'Assign or escalate a ticket to an admin/team and update its priority', bodyExample: { assignedAdminId: id, assignedTeam: 'Finance Team', priority: 'high' } },
  { path: '/admin/support-requests/{requestId}/replies', method: 'post', tag: 'new-admin', summary: 'Reply to the customer with optional uploaded image attachments', description: 'Send multipart/form-data. Add each JPG, PNG, or WEBP image under the attachments field; do not send attachment URLs. Up to 10 images of 10 MB each are accepted.', multipart: true, multipartFileField: 'attachments', multipartFileMaxCount: 10, requiredBodyFields: ['message'], bodyProperties: { message: { type: 'string', minLength: 1, maxLength: 5000 } }, bodyExample: { message: 'We checked the transfer and will update you shortly.' } },
  { path: '/admin/support-requests/{requestId}/notes', method: 'post', tag: 'new-admin', summary: 'Add a private note visible only to administrators', bodyExample: { content: 'Review previous wallet adjustments before responding.' } },
  { path: '/admin/support-requests/{requestId}/resolve', method: 'post', tag: 'new-admin', summary: 'Resolve a ticket with a required resolution summary', bodyExample: { resolution: 'The deposit was reconciled and credited to the customer wallet.' } },
  { path: '/admin/support-requests/{requestId}', method: 'patch', tag: 'new-admin', summary: 'Update ticket status, assignment, priority, or resolution', bodyExample: { status: 'pending_customer', note: 'Waiting for the customer to provide a transfer reference.' } },
  { path: '/admin/materials/summary', method: 'get', tag: 'new-admin', summary: 'Fetch material summary cards with current-versus-previous-period changes', description: 'Use range=7d, 30d, 90d, or 12m, or provide both startDate and endDate as ISO dates. A custom date interval takes precedence over range and is compared with the immediately preceding interval of the same duration. If no filter is supplied, range defaults to 30d.', queryParams: ['range', 'startDate', 'endDate'], responseExample: { message: 'success', data: { range: 'custom', filters: { range: 'custom', startDate: '2026-11-01T00:00:00.000Z', endDate: '2026-11-30T23:59:59.999Z', previousStartDate: '2026-10-02T00:00:00.000Z', previousEndDate: '2026-11-01T00:00:00.000Z' }, activeListings: 120, newOrders: 35, deliveriesInProgress: 8, returnedOrders: 2, cancelledOrders: 3, changes: { newOrders: { current: 35, previous: 28, percentageChange: 25 } } } } },
  { path: '/admin/materials/products', method: 'get', tag: 'new-admin', summary: 'Search and filter the admin Product Catalog table', queryParams: ['page', 'limit', 'search', 'status', 'category', 'merchantId'] },
  { path: '/admin/materials/products/{productId}/details', method: 'get', tag: 'new-admin', summary: 'Fetch material listing, stock, merchant, product ratings, and recent comments', queryParams: ['page', 'limit', 'search'] },
  { path: '/admin/materials/products/{productId}/reviews', method: 'get', tag: 'new-admin', summary: 'Fetch searchable product reviews, rating distribution, and merchant rating', queryParams: ['page', 'limit', 'search'] },
  { path: '/admin/materials/products/{productId}/orders', method: 'get', tag: 'new-admin', summary: 'Fetch orders containing a specific material listing and its status summary', queryParams: ['page', 'limit', 'search', 'deliveryStatus', 'paymentStatus'], responseExample: { message: 'success', data: { orders: [{ orderId: id, orderDate: '2026-12-10T14:30:00.000Z', productName: 'Cement', quantity: 10, salePrice: 90000, paymentStatus: 'paid', deliveryStatus: 'outForDelivery' }], summary: { productId, totalOrders: 12, orderSummary: { new: 2, ongoing: 7, returned: 0, canceled: 1, completed: 2 } }, pagination: { page: 1, limit: 10, total: 12, pages: 2 } } } },
  { path: '/admin/materials/products/{productId}/orders/summary', method: 'get', tag: 'new-admin', summary: 'Fetch order and sales summary for a specific material listing', description: 'Returns aggregate order count, units sold, sales value, discounts, payment-status totals, delivery-status totals, and orderSummary buckets for new, ongoing, returned, canceled, and completed orders. Optional search, deliveryStatus, and paymentStatus filters match the product orders endpoint.', queryParams: ['search', 'deliveryStatus', 'paymentStatus'], responseExample: { message: 'success', data: { productId, totalOrders: 12, totalUnits: 85, totalSales: 1250000, totalDiscount: 45000, averageOrderValue: 104166.67, latestOrderAt: '2026-12-10T14:30:00.000Z', paymentSummary: { paid: 10, unpaid: 1, pending: 1, failed: 0 }, deliverySummary: { orderConfirmed: 2, outForDelivery: 3, delivered: 4, received: 2, canceled: 1, returned: 0 }, orderSummary: { new: 2, ongoing: 7, returned: 0, canceled: 1, completed: 2 }, filters: { search: null, deliveryStatus: null, paymentStatus: null } } } },
  { path: '/admin/materials/products/{productId}/delist', method: 'post', tag: 'new-admin', summary: 'Remove a material listing from the marketplace', description: 'reason is optional. If omitted, the backend records a default audit reason.', bodyExample: { reason: 'Listing information requires merchant correction' }, successStatus: '200' },
  { path: '/admin/materials/products/{productId}/list', method: 'post', tag: 'new-admin', summary: 'List a material on the marketplace', description: 'Sets the material status to active and clears its delisted flag. reason is optional and is used only for the audit record.', bodyExample: { reason: 'Listing reviewed and approved' }, successStatus: '200' },
  { path: '/admin/materials/orders', method: 'get', tag: 'new-admin', summary: 'Search and filter the admin material Orders table', queryParams: ['page', 'limit', 'search', 'deliveryStatus', 'paymentStatus'] },
  { path: '/admin/materials/orders/{orderId}/details', method: 'get', tag: 'new-admin', summary: 'Fetch order, selected product, buyer, merchant, delivery, and review details', queryParams: ['productId', 'page', 'limit', 'search'] },
  { path: '/admin/materials/orders/{orderId}/returns', method: 'post', tag: 'new-admin', summary: 'Initiate an audited order return with stock restoration and applicable refund', bodyExample: { reason: 'Buyer reported that delivered goods did not match the order' }, successStatus: '200' },
  { path: '/admin/payments/summary', method: 'get', tag: 'new-admin', summary: 'Fetch escrow, user balance, withdrawal, failure, and gross-volume cards', queryParams: ['range', 'currency'] },
  { path: '/admin/payments', method: 'get', tag: 'new-admin', summary: 'Search and filter the normalized admin transaction table', queryParams: ['page', 'limit', 'search', 'status', 'type', 'paymentMethod', 'serviceType', 'currency', 'startDate', 'endDate'] },
  { path: '/admin/payments/withdrawals', method: 'get', tag: 'new-admin', summary: 'Fetch and filter withdrawal requests', queryParams: ['page', 'limit', 'search', 'status', 'currency', 'startDate', 'endDate'] },
  { path: '/admin/payments/withdrawals/{transactionId}/approve', method: 'post', tag: 'new-admin', summary: 'Approve a pending withdrawal and initiate its Paystack transfer', bodyExample: { reason: 'Payout details and available balance verified' }, successStatus: '200' },
  { path: '/admin/payments/withdrawals/{transactionId}/decline', method: 'post', tag: 'new-admin', summary: 'Decline a pending withdrawal and release held funds', bodyExample: { reason: 'Payout account could not be verified' }, successStatus: '200' },
  { path: '/admin/payments/{transactionId}/details', method: 'get', tag: 'new-admin', summary: 'Fetch normalized transaction details and linked records' },
  { path: '/admin/payments/{transactionId}/pdf', method: 'get', tag: 'new-admin', summary: 'Download the transaction receipt as a PDF' },
  { path: '/admin/customers/summary', method: 'get', tag: 'new-admin', summary: 'Fetch customer totals for active, KYC-pending, inactive, expert, and merchant cards' },
  { path: '/admin/customers', method: 'get', tag: 'new-admin', summary: 'Search and filter the customer table', queryParams: ['page', 'limit', 'search', 'status', 'kyc', 'type', 'profileComplete'] },
  { path: '/admin/customers', method: 'post', tag: 'new-admin', summary: 'Create a customer profile manually and email a password setup link', multipart: true, bodyExample: { userName: 'tkwills75', email: 'tokunbo@example.com', firstName: 'Tokunbo', lastName: 'Williams', countryCode: '+234', mobile: '8012345678', languages: ['English'], houseAddress: '7 Funds Street', city: 'Surulere', state: 'Lagos State', country: 'Nigeria', bio: 'Project manager' } },
  { path: '/admin/customers/{customerId}/overview', method: 'get', tag: 'new-admin', summary: 'Fetch customer header, rating, tags, wallets, and balance change' },
  { path: '/admin/customers/{customerId}/details', method: 'get', tag: 'new-admin', summary: 'Fetch the User Details tab' },
  { path: '/admin/customers/{customerId}/services', method: 'get', tag: 'new-admin', summary: 'Fetch service profiles, credentials, images, and service metrics' },
  { path: '/admin/customers/{customerId}/jobs', method: 'get', tag: 'new-admin', summary: 'Fetch jobs owned by or applied to by the customer', queryParams: ['page', 'limit', 'search', 'status'] },
  { path: '/admin/customers/{customerId}/listings', method: 'get', tag: 'new-admin', summary: "Fetch the customer's marketplace listings", queryParams: ['page', 'limit', 'search', 'status'] },
  { path: '/admin/customers/{customerId}/orders', method: 'get', tag: 'new-admin', summary: 'Fetch orders placed by the customer', queryParams: ['page', 'limit', 'status'] },
  { path: '/admin/customers/{customerId}/sales', method: 'get', tag: 'new-admin', summary: 'Fetch product sales where the customer is the merchant', queryParams: ['page', 'limit', 'search', 'status'] },
  { path: '/admin/customers/{customerId}/transactions', method: 'get', tag: 'new-admin', summary: 'Fetch normalized customer inflow and outflow transactions', queryParams: ['page', 'limit', 'search', 'status', 'type'] },
  { path: '/admin/customers/{customerId}/subscriptions', method: 'get', tag: 'new-admin', summary: 'Fetch current/history subscriptions, available plans, and receipts', queryParams: ['page', 'limit'] },
  { path: '/admin/customers/{customerId}/profile', method: 'patch', tag: 'new-admin', summary: 'Edit permitted customer contact and address fields', bodyExample: { countryCode: '+234', mobile: '8012345678', languages: ['English'], houseAddress: '7 Funds Street', city: 'Surulere', state: 'Lagos State', country: 'Nigeria' } },
  { path: '/admin/customers/{customerId}/messages', method: 'post', tag: 'new-admin', summary: 'Send an in-app notification and email to a customer', bodyExample: { subject: 'Account update', message: 'Please review your account information.' } },
  { path: '/admin/customers/{customerId}/password-reset', method: 'post', tag: 'new-admin', summary: 'Email a one-time 30-minute password reset link to a customer', successStatus: '200' },
  { path: '/admin/customers/{customerId}/suspensions', method: 'post', tag: 'new-admin', summary: 'Suspend a customer with type, approved reason, and context', bodyExample: { type: 'temporary', reason: 'Policy Violation', context: 'Supporting context', expiresAt: '2026-12-01T00:00:00.000Z' }, successStatus: '200' },
  { path: '/admin/customers/{customerId}/reactivate', method: 'post', tag: 'new-admin', summary: 'Reactivate a suspended customer with a reason', bodyExample: { reason: 'Review completed and access restored' }, successStatus: '200' },
  { path: '/admin/customers/{customerId}/wallet-adjustments', method: 'post', tag: 'new-admin', summary: 'Credit or debit a wallet idempotently with an audit reason', bodyExample: { direction: 'credit', amount: 9000, currency: 'NGN', reason: 'Approved account correction', idempotencyKey: 'frontend-generated-uuid' }, successStatus: '200' },
  { path: '/admin/customers/{customerId}/audit-history', method: 'get', tag: 'new-admin', summary: 'Fetch customer admin action history', queryParams: ['page', 'limit'] },
];

const operationFor = (route: RouteDoc): Record<string, unknown> => {
  const parameters: Record<string, unknown>[] = [];
  for (const match of route.path.matchAll(/\{([^}]+)\}/g)) {
    parameters.push({
      name: match[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    });
  }
  for (const name of route.queryParams ?? []) {
    parameters.push({ name, in: 'query', required: false, schema: querySchema(name) });
  }

  const acceptsBody = route.method === 'post' || route.method === 'patch' || route.method === 'put';
  const operation: Record<string, unknown> = {
    tags: [route.tag],
    summary: route.summary,
    description: route.description || route.summary,
    operationId: operationIdFor(route),
    security: route.auth === false ? [] : [{ bearerAuth: [] }],
    ...(parameters.length > 0 ? { parameters } : {}),
    responses: {
      [route.successStatus ?? (route.method === 'post' ? '201' : '200')]: {
        description: 'Successful response',
        ...(route.responseExample ? { content: { 'application/json': { example: route.responseExample } } } : {}),
      },
      ...(route.auth === false ? {} : { '401': { description: 'Unauthorized' } }),
      '400': { description: 'Invalid request parameters or payload' },
      ...(route.auth === false ? {} : { '403': { description: 'Authenticated but not permitted to perform this action' } }),
      '404': { description: 'Requested resource was not found' },
      '500': { description: 'Unexpected server error' },
    },
  };

  if (acceptsBody) {
    const contentType = route.multipart ? 'multipart/form-data' : 'application/json';
    const multipartProperties = route.multipartFileField ? {
      [route.multipartFileField]: {
        type: 'array',
        maxItems: route.multipartFileMaxCount ?? 10,
        items: { type: 'string', format: 'binary' },
        description: 'Upload files using multipart/form-data; URL strings are not accepted.',
      },
    } : {};
    operation.requestBody = {
      required: Boolean(route.bodyExample || route.multipart),
      content: {
        [contentType]: {
          schema: {
            type: 'object',
            additionalProperties: true,
            ...(route.requiredBodyFields?.length ? { required: route.requiredBodyFields } : {}),
            properties: { ...(route.bodyProperties || {}), ...multipartProperties },
          },
          ...(route.bodyExample ? { example: route.bodyExample } : {}),
        },
      },
    };
  }

  return operation;
};

export const additionalSwaggerPaths = routes.reduce<Record<string, Record<string, unknown>>>((paths, route) => {
  paths[route.path] ??= {};
  paths[route.path][route.method] = operationFor(route);
  return paths;
}, {});

