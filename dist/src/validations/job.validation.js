"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateCancelJob = exports.validateConvertJobToRecurring = exports.validateRecurringJob = exports.validateUpdateMilestonePayment = exports.validatePostQuote = exports.validateMilestoneRejection = exports.validateMilestoneStatusUpdate = exports.validateAttentionViewed = exports.validateQuoteStatusUpdate = exports.validateDirectJobResponse = exports.validateApplicationStatusUpdate = exports.validateCounterBidResponse = exports.validateCounterBid = exports.validateProjectApplication = exports.validateUpdateJob = exports.validateJob = exports.validateReviewJobOwner = exports.validateJobAnalyticsQuery = exports.validateFetchJobsByStatus = void 0;
const joi_1 = __importDefault(require("joi"));
const jobs_enum_1 = require("../enums/jobs.enum");
const project_enum_1 = require("../enums/project.enum");
// ===================== SHARED REUSABLE SCHEMAS =====================
const locationSchema = joi_1.default.object({
    address: joi_1.default.string().required().messages({
        'string.empty': 'Location address is required',
        'any.required': 'Location address is required',
    }),
    lat: joi_1.default.number().optional(),
    lng: joi_1.default.number().optional(),
});
const budgetSchema = joi_1.default.object({
    currency: joi_1.default.string().required().messages({
        'string.empty': 'Currency is required',
        'any.required': 'Currency is required',
    }),
    amount: joi_1.default.number().positive().required().messages({
        'number.base': 'Amount must be a number',
        'number.positive': 'Amount must be a positive number',
        'any.required': 'Amount is required',
    }),
});
const recurringBudgetSchema = budgetSchema.keys({
    period: joi_1.default.string()
        .valid(...Object.values(jobs_enum_1.JobFrequencyEnum))
        .required()
        .messages({
        'any.only': 'Invalid recurring period, must be one of: ' + Object.values(jobs_enum_1.JobFrequencyEnum).join(', '),
        'any.required': 'Recurring period is required',
    }),
});
const jobScheduleSchema = joi_1.default.object({
    startDate: joi_1.default.date().required().messages({
        'date.base': 'Schedule start date must be a valid date',
        'any.required': 'Schedule start date is required',
    }),
    endDate: joi_1.default.date().optional().min(joi_1.default.ref('startDate')).messages({
        'date.base': 'Schedule end date must be a valid date',
        'date.min': 'Schedule end date must be after start date',
    }),
});
const jobDurationSchema = joi_1.default.object({
    value: joi_1.default.number().positive().required().messages({
        'number.base': 'Duration value must be a number',
        'number.positive': 'Duration value must be a positive number',
        'any.required': 'Duration value is required',
    }),
    unit: joi_1.default.string()
        .valid(...Object.values(jobs_enum_1.DurationUnitEnum))
        .required()
        .messages({
        'any.only': 'Invalid duration unit, must be one of: ' + Object.values(jobs_enum_1.DurationUnitEnum).join(', '),
        'any.required': 'Duration unit is required',
    }),
});
// Forbidden schemas (used when a block should NOT be present)
const forbiddenString = joi_1.default.any().forbidden().messages({ 'any.unknown': 'This field is not allowed for the selected job urgency' });
const forbiddenObject = joi_1.default.any().forbidden().messages({ 'any.unknown': 'This field is not allowed for the selected job urgency' });
const forbiddenArray = joi_1.default.array().forbidden().messages({ 'any.unknown': 'This field is not allowed for the selected job urgency' });
const validateFetchJobsByStatus = (req, res, next) => {
    const schema = joi_1.default.object({
        status: joi_1.default.string()
            .valid(jobs_enum_1.JobStatusEnum.listed, jobs_enum_1.JobStatusEnum.pending, jobs_enum_1.JobStatusEnum.in_review, "in_review", jobs_enum_1.JobStatusEnum.complete, jobs_enum_1.JobStatusEnum.active, jobs_enum_1.JobStatusEnum.paused, jobs_enum_1.JobStatusEnum.overdue)
            .required(),
        orderBy: joi_1.default.string().valid("newest", "oldest").default("newest"),
        page: joi_1.default.number().integer().min(1).default(1),
        limit: joi_1.default.number().integer().min(1).max(100).default(10),
    });
    const { error, value } = schema.validate(req.query, { abortEarly: false });
    if (error) {
        res.status(400).json({ errors: error.details.map((detail) => detail.message) });
        return;
    }
    req.query = value;
    next();
};
exports.validateFetchJobsByStatus = validateFetchJobsByStatus;
const validateJobAnalyticsQuery = (req, res, next) => {
    const schema = joi_1.default.object({
        year: joi_1.default.number().integer().min(2000).max(2100),
        month: joi_1.default.number().integer().min(1).max(12),
        startDate: joi_1.default.date().iso(),
        endDate: joi_1.default.date().iso().min(joi_1.default.ref('startDate')),
    }).and('startDate', 'endDate');
    const { error, value } = schema.validate(req.query, { abortEarly: false });
    if (error) {
        res.status(400).json({ errors: error.details.map(detail => detail.message) });
        return;
    }
    req.query = value;
    next();
};
exports.validateJobAnalyticsQuery = validateJobAnalyticsQuery;
const validateReviewJobOwner = (req, res, next) => {
    const schema = joi_1.default.object({
        rating: joi_1.default.number().integer().min(1).max(5).required(),
        comment: joi_1.default.string().trim().max(2000).allow(""),
        rateCommunication: joi_1.default.number().integer().min(1).max(5),
        isRecommendOwner: joi_1.default.boolean(),
    });
    const { error } = schema.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ errors: error.details.map((detail) => detail.message) });
        return;
    }
    next();
};
exports.validateReviewJobOwner = validateReviewJobOwner;
// ===================== CREATE JOB VALIDATION =====================
const validateJob = (req, res, next) => {
    const jobValidation = joi_1.default.object({
        // ===== Shared fields (required for all) =====
        jobCategory: joi_1.default.string().required().messages({
            'string.empty': 'Job category is required',
            'any.required': 'Job category is required',
        }),
        service: joi_1.default.string().required().messages({
            'string.empty': 'Service is required',
            'any.required': 'Service is required',
        }),
        title: joi_1.default.string().required().messages({
            'string.empty': 'Title is required',
            'any.required': 'Title is required',
        }),
        description: joi_1.default.string().required().messages({
            'string.empty': 'Description is required',
            'any.required': 'Description is required',
        }),
        jobUrgency: joi_1.default.string()
            .valid(...Object.values(jobs_enum_1.JobUrgencyEnum))
            .required()
            .messages({
            'any.only': 'Invalid job urgency, must be one of: ' + Object.values(jobs_enum_1.JobUrgencyEnum).join(', '),
            'any.required': 'Job urgency is required',
        }),
        location: locationSchema.required().messages({
            'any.required': 'Location is required',
        }),
        // Not collected for direct hire (jobs assigned via expertId) - the server
        // forces allowBidding=false and leaves experienceLevel unset in that flow.
        allowBidding: joi_1.default.when('expertId', {
            is: joi_1.default.string().trim().min(1).required(),
            then: joi_1.default.boolean().optional(),
            otherwise: joi_1.default.boolean().required().messages({
                'boolean.base': 'Allow bidding must be true or false',
                'any.required': 'Allow bidding is required',
            }),
        }),
        experienceLevel: joi_1.default.when('expertId', {
            is: joi_1.default.string().trim().min(1).required(),
            then: joi_1.default.string().valid(...Object.values(jobs_enum_1.ExperienceLevelEnum)).optional(),
            otherwise: joi_1.default.string()
                .valid(...Object.values(jobs_enum_1.ExperienceLevelEnum))
                .required()
                .messages({
                'any.only': 'Invalid experience level, must be one of: ' + Object.values(jobs_enum_1.ExperienceLevelEnum).join(', '),
                'any.required': 'Experience level is required',
            }),
        }),
        expertId: joi_1.default.string().optional().allow('').messages({
            'string.base': 'Expert ID must be a string',
        }),
        // ===== Conditional fields based on jobUrgency =====
        // right_now block
        jobDuration: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.right_now,
            then: jobDurationSchema.required().messages({
                'any.required': 'Job duration is required for immediate jobs',
            }),
            otherwise: forbiddenObject,
        }),
        totalBudget: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.right_now,
            then: budgetSchema.required().messages({
                'any.required': 'Total budget is required for immediate jobs',
            }),
            otherwise: forbiddenObject,
        }),
        // in_future block
        jobSchedule: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.in_future,
            then: jobScheduleSchema.required().messages({
                'any.required': 'Job schedule is required for future jobs',
            }),
            otherwise: forbiddenObject,
        }),
        estimatedBudget: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.in_future,
            then: budgetSchema.required().messages({
                'any.required': 'Estimated budget is required for future jobs',
            }),
            otherwise: forbiddenObject,
        }),
        // regularly block
        jobFrequency: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.regularly,
            then: joi_1.default.string()
                .valid(...Object.values(jobs_enum_1.JobFrequencyEnum))
                .required()
                .messages({
                'any.only': 'Invalid job frequency, must be one of: ' + Object.values(jobs_enum_1.JobFrequencyEnum).join(', '),
                'any.required': 'Job frequency is required for recurring jobs',
            }),
            otherwise: forbiddenString,
        }),
        startDate: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.regularly,
            then: joi_1.default.date().required().messages({
                'date.base': 'Start date must be a valid date',
                'any.required': 'Start date is required for recurring jobs',
            }),
            otherwise: joi_1.default.any().forbidden().messages({ 'any.unknown': 'Start date is only allowed for recurring jobs' }),
        }),
        endDate: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.regularly,
            then: joi_1.default.date().optional().min(joi_1.default.ref('startDate')).messages({
                'date.base': 'End date must be a valid date',
                'date.min': 'End date must be after start date',
            }),
            otherwise: joi_1.default.any().forbidden().messages({ 'any.unknown': 'End date is only allowed for recurring jobs' }),
        }),
        recurringBudget: joi_1.default.when('jobUrgency', {
            is: jobs_enum_1.JobUrgencyEnum.regularly,
            then: recurringBudgetSchema.required().messages({
                'any.required': 'Recurring budget is required for recurring jobs',
            }),
            otherwise: forbiddenObject,
        }),
        // ===== Old fields kept for backward compatibility (all optional) =====
        category: joi_1.default.string().optional(),
        type: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobType)).optional(),
        budget: joi_1.default.number().optional(),
        duration: joi_1.default.object({
            number: joi_1.default.number().optional(),
            period: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobPeriod)).optional(),
        }).optional(),
        expertLevel: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobExpertLevel)).optional(),
        jobFiles: joi_1.default.array().items(joi_1.default.string()).optional(),
        maximumPrice: joi_1.default.number().optional(),
        bidRange: joi_1.default.number().optional(),
        achievementDetails: joi_1.default.string().optional(),
        currency: joi_1.default.string().optional(),
        milestones: joi_1.default.array().items(joi_1.default.object({
            timeFrame: joi_1.default.object({
                number: joi_1.default.number().positive().required().messages({
                    'number.base': 'Milestone duration must be a number',
                    'number.positive': 'Milestone duration must be a positive number',
                    'any.required': 'Milestone duration is required',
                }),
                period: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobPeriod)).required().messages({
                    'any.only': 'Invalid milestone duration unit, must be one of: ' + Object.values(jobs_enum_1.JobPeriod).join(', '),
                    'any.required': 'Milestone duration unit is required',
                }),
            }).required().messages({
                'any.required': 'Milestone duration is required',
            }),
            achievement: joi_1.default.string().required().messages({
                'string.empty': 'Milestone achievement details are required',
                'any.required': 'Milestone achievement details are required',
            }),
            amount: joi_1.default.number().positive().required().messages({
                'number.base': 'Milestone payment amount must be a number',
                'number.positive': 'Milestone payment amount must be a positive number',
                'any.required': 'Milestone payment amount is required',
            }),
            currency: joi_1.default.string().optional(),
        })).max(5).optional().messages({
            'array.max': 'Cannot have more than 5 milestones',
        }),
        userName: joi_1.default.string().optional(),
        email: joi_1.default.string().optional(),
        identifier: joi_1.default.string().optional(),
        artisan: joi_1.default.string().optional(),
    });
    const { error } = jobValidation.validate(req.body, { abortEarly: false, allowUnknown: true });
    if (error) {
        const errorMessages = error.details.map((detail) => detail.message);
        res.status(400).json({ errors: errorMessages });
        return;
    }
    next();
};
exports.validateJob = validateJob;
// ===================== UPDATE JOB VALIDATION =====================
const validateUpdateJob = (req, res, next) => {
    const updateJobValidation = joi_1.default.object({
        // Shared fields (all optional for update)
        jobCategory: joi_1.default.string().optional(),
        service: joi_1.default.string().optional(),
        title: joi_1.default.string().optional(),
        description: joi_1.default.string().optional(),
        images: joi_1.default.array().items(joi_1.default.string()).optional(),
        jobUrgency: joi_1.default.string()
            .valid(...Object.values(jobs_enum_1.JobUrgencyEnum))
            .optional()
            .messages({
            'any.only': 'Invalid job urgency, must be one of: ' + Object.values(jobs_enum_1.JobUrgencyEnum).join(', '),
        }),
        location: locationSchema.optional(),
        allowBidding: joi_1.default.boolean().optional(),
        experienceLevel: joi_1.default.string()
            .valid(...Object.values(jobs_enum_1.ExperienceLevelEnum))
            .optional()
            .messages({
            'any.only': 'Invalid experience level, must be one of: ' + Object.values(jobs_enum_1.ExperienceLevelEnum).join(', '),
        }),
        expertId: joi_1.default.string().optional().allow(''),
        // Conditional fields - only allowed based on jobUrgency
        // We use .when() on jobUrgency which may or may not be present in the update
        // If jobUrgency is provided, enforce the block rules
        // If not provided, allow the fields to be present (the pre-save hook will sanitize)
        jobDuration: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.right_now,
                then: jobDurationSchema.optional(),
                otherwise: forbiddenObject,
            }),
            otherwise: jobDurationSchema.optional(),
        }),
        totalBudget: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.right_now,
                then: budgetSchema.optional(),
                otherwise: forbiddenObject,
            }),
            otherwise: budgetSchema.optional(),
        }),
        jobSchedule: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.in_future,
                then: jobScheduleSchema.optional(),
                otherwise: forbiddenObject,
            }),
            otherwise: jobScheduleSchema.optional(),
        }),
        estimatedBudget: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.in_future,
                then: budgetSchema.optional(),
                otherwise: forbiddenObject,
            }),
            otherwise: budgetSchema.optional(),
        }),
        jobFrequency: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.regularly,
                then: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobFrequencyEnum)).optional(),
                otherwise: forbiddenString,
            }),
            otherwise: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobFrequencyEnum)).optional(),
        }),
        startDate: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.regularly,
                then: joi_1.default.date().optional(),
                otherwise: joi_1.default.any().forbidden().messages({ 'any.unknown': 'Start date is only allowed for recurring jobs' }),
            }),
            otherwise: joi_1.default.date().optional(),
        }),
        endDate: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.regularly,
                then: joi_1.default.date().optional().min(joi_1.default.ref('startDate')).messages({
                    'date.min': 'End date must be after start date',
                }),
                otherwise: joi_1.default.any().forbidden().messages({ 'any.unknown': 'End date is only allowed for recurring jobs' }),
            }),
            otherwise: joi_1.default.date().optional(),
        }),
        recurringBudget: joi_1.default.when('jobUrgency', {
            is: joi_1.default.exist(),
            then: joi_1.default.when('jobUrgency', {
                is: jobs_enum_1.JobUrgencyEnum.regularly,
                then: recurringBudgetSchema.optional(),
                otherwise: forbiddenObject,
            }),
            otherwise: recurringBudgetSchema.optional(),
        }),
        // ===== Old fields kept for backward compatibility =====
        category: joi_1.default.string().optional(),
        type: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobType)).optional(),
        budget: joi_1.default.number().optional(),
        duration: joi_1.default.object({
            number: joi_1.default.number().optional(),
            period: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobPeriod)).optional(),
        }).optional(),
        expertLevel: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobExpertLevel)).optional(),
        jobFiles: joi_1.default.array().items(joi_1.default.string()).optional(),
        maximumPrice: joi_1.default.number().optional(),
        bidRange: joi_1.default.number().optional(),
        achievementDetails: joi_1.default.string().optional(),
        currency: joi_1.default.string().optional(),
        milestones: joi_1.default.array()
            .items(joi_1.default.object({
            timeFrame: joi_1.default.object({
                number: joi_1.default.number().positive().optional(),
                period: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobPeriod)).optional(),
            }).optional(),
            achievement: joi_1.default.string().optional(),
            amount: joi_1.default.number().positive().optional(),
            currency: joi_1.default.string().optional(),
        }))
            .max(5)
            .messages({
            'array.max': 'Cannot have more than 5 milestones',
        })
            .optional(),
    });
    const { error } = updateJobValidation.validate(req.body, { abortEarly: false, allowUnknown: true });
    if (error) {
        const errorMessages = error.details.map((detail) => detail.message);
        res.status(400).json({ errors: errorMessages });
        return;
    }
    next();
};
exports.validateUpdateJob = validateUpdateJob;
// ===================== OTHER VALIDATORS (KEPT AS-IS) =====================
const validateProjectApplication = (req, res, next) => {
    const projectValidation = joi_1.default.object({
        jobId: joi_1.default.string().required().messages({
            'string.empty': 'Job ID is required',
        }),
        businessId: joi_1.default.string().required().messages({
            'string.empty': 'Business ID is required',
        }),
        type: joi_1.default.string().valid('biddable', 'regular').required().messages({
            'any.only': 'Invalid job type, must be "biddable" or "regular"',
            'any.required': 'Job type is required',
        }),
        maximumPrice: joi_1.default.when('type', {
            is: 'biddable',
            then: joi_1.default.number().required().messages({
                'number.base': 'Maximum price must be a number',
                'any.required': 'Maximum price is required for biddable jobs',
            }),
            otherwise: joi_1.default.forbidden(),
        }),
        milestones: joi_1.default.when('type', {
            is: 'biddable',
            then: joi_1.default.array().items(joi_1.default.object({
                milestoneId: joi_1.default.string().required().messages({
                    'string.empty': 'Milestone ID is required',
                }),
                amount: joi_1.default.number().required().messages({
                    'number.base': 'Amount must be a number',
                    'any.required': 'Amount is required',
                }),
                achievement: joi_1.default.string().required().messages({
                    'string.empty': 'Achievement is required',
                }),
            })).min(1).required().messages({
                'array.min': 'At least one milestone is required',
            }),
            otherwise: joi_1.default.forbidden(),
        }),
    });
    const { error } = projectValidation.validate(req.body);
    if (error) {
        res.status(400).json({ message: error.details[0].message });
        return;
    }
    next();
};
exports.validateProjectApplication = validateProjectApplication;
const validateCounterBid = (req, res, next) => {
    const validation = joi_1.default.object({
        maximumPrice: joi_1.default.number().positive().required(),
        milestones: joi_1.default.array().items(joi_1.default.object({
            milestoneId: joi_1.default.string().required(),
            amount: joi_1.default.number().positive().required(),
            achievement: joi_1.default.string().trim().required(),
        })).min(1).max(5).required(),
        message: joi_1.default.string().trim().max(500).optional().allow(''),
    });
    const { error } = validation.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ message: error.details.map(detail => detail.message).join(', ') });
        return;
    }
    next();
};
exports.validateCounterBid = validateCounterBid;
const validateCounterBidResponse = (req, res, next) => {
    const validation = joi_1.default.object({
        action: joi_1.default.string().valid('accept', 'reject').required(),
    });
    const { error } = validation.validate(req.body);
    if (error) {
        res.status(400).json({ message: error.details[0].message });
        return;
    }
    next();
};
exports.validateCounterBidResponse = validateCounterBidResponse;
const validateApplicationStatusUpdate = (req, res, next) => {
    const validation = joi_1.default.object({
        status: joi_1.default.string().valid(project_enum_1.ProjectStatusEnum.applied, project_enum_1.ProjectStatusEnum.pending, project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.rejected, project_enum_1.ProjectStatusEnum.pause, project_enum_1.ProjectStatusEnum.unpause).required(),
    });
    const { error, value } = validation.validate(req.body, { abortEarly: false, stripUnknown: true });
    if (error) {
        res.status(400).json({ message: error.details.map(detail => detail.message).join(', ') });
        return;
    }
    req.body = value;
    next();
};
exports.validateApplicationStatusUpdate = validateApplicationStatusUpdate;
const validateDirectJobResponse = (req, res, next) => {
    const schema = joi_1.default.object({
        status: joi_1.default.string().valid(project_enum_1.ProjectStatusEnum.accepted, project_enum_1.ProjectStatusEnum.rejected).required(),
        businessId: joi_1.default.string().hex().length(24),
    });
    const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
    if (error) {
        res.status(400).json({ errors: error.details.map(detail => detail.message) });
        return;
    }
    req.body = value;
    next();
};
exports.validateDirectJobResponse = validateDirectJobResponse;
const validateQuoteStatusUpdate = (req, res, next) => {
    const schema = joi_1.default.object({
        status: joi_1.default.string().valid(project_enum_1.QuoteStatusEnum.accepted, project_enum_1.QuoteStatusEnum.rejected).required(),
    });
    const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
    if (error) {
        res.status(400).json({ errors: error.details.map(detail => detail.message) });
        return;
    }
    req.body = value;
    next();
};
exports.validateQuoteStatusUpdate = validateQuoteStatusUpdate;
const validateAttentionViewed = (req, res, next) => {
    const validation = joi_1.default.object({
        eventIds: joi_1.default.array().items(joi_1.default.string().required()).min(1),
        viewedThrough: joi_1.default.date().iso().max('now'),
    }).or('eventIds', 'viewedThrough');
    const { error } = validation.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ message: error.details.map(detail => detail.message).join(', ') });
        return;
    }
    next();
};
exports.validateAttentionViewed = validateAttentionViewed;
const validateMilestoneStatusUpdate = (req, res, next) => {
    const milestoneValidation = joi_1.default.object({
        status: joi_1.default.string()
            .valid(...Object.values(jobs_enum_1.MilestoneEnum))
            .required()
            .messages({
            'any.only': `Invalid status, must be one of: ${Object.values(jobs_enum_1.MilestoneEnum).join(', ')}`,
            'any.required': 'Status is required',
        }),
        additionalAmount: joi_1.default.number().optional().allow("").messages({
            'number.base': 'Additional amount must be a number',
        }),
        note: joi_1.default.string().optional().allow("").messages({
            'string.base': 'Note must be a string',
        }),
    });
    const { error } = milestoneValidation.validate(req.body, { abortEarly: false });
    if (error) {
        const errorMessages = error.details.map((detail) => detail.message);
        res.status(400).json({ errors: errorMessages });
        return;
    }
    next();
};
exports.validateMilestoneStatusUpdate = validateMilestoneStatusUpdate;
const validateMilestoneRejection = (req, res, next) => {
    const { error } = joi_1.default.object({
        reason: joi_1.default.string().trim().min(3).max(1000).required().messages({
            'string.empty': 'Rejection reason is required',
            'string.min': 'Rejection reason must be at least 3 characters',
            'string.max': 'Rejection reason cannot exceed 1000 characters',
            'any.required': 'Rejection reason is required',
        }),
    }).validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ message: error.details.map(detail => detail.message).join(', ') });
        return;
    }
    next();
};
exports.validateMilestoneRejection = validateMilestoneRejection;
const validatePostQuote = (req, res, next) => {
    const quoteValidation = joi_1.default.object({
        totalAmount: joi_1.default.number().required().messages({
            'number.empty': 'Total amount must be a number',
            'any.required': 'Total amount is required',
        }),
        jobId: joi_1.default.string().required().messages({
            'string.empty': 'Job ID must be a string',
            'any.required': 'Job ID is required',
        }),
        milestones: joi_1.default.array()
            .items(joi_1.default.object({
            milestoneId: joi_1.default.string().required().messages({
                'string.empty': 'Milestone ID must be a string',
                'any.required': 'Milestone ID is required',
            }),
            amount: joi_1.default.number().required().messages({
                'number.base': 'Amount must be a number',
                'any.required': 'Amount is required',
            }),
            achievement: joi_1.default.string().required().messages({
                'string.empty': 'Achievement must be a string',
                'any.required': 'Achievement is required',
            }),
        }))
            .min(1)
            .required()
            .messages({
            'array.min': 'At least one milestone is required',
            'any.required': 'Milestones are required',
        }),
    });
    const { error } = quoteValidation.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ message: error.details.map(detail => detail.message).join(', ') });
        return;
    }
    next();
};
exports.validatePostQuote = validatePostQuote;
const validateUpdateMilestonePayment = (req, res, next) => {
    const milestoneValidation = joi_1.default.object({
        amountPaid: joi_1.default.number().required().messages({
            'number.empty': 'Amount Paid must be a number',
            'any.required': 'Amount Paid is required',
        }),
        jobId: joi_1.default.string().required().messages({
            'string.empty': 'Job ID must be a string',
            'any.required': 'Job ID is required',
        }),
        milestoneId: joi_1.default.string().required().messages({
            'string.empty': 'Milestone ID must be a string',
            'any.required': 'Milestone ID  ID is required',
        }),
        paymentMethod: joi_1.default.string().required().messages({
            'string.empty': 'Payment Method must be a string',
            'any.required': 'Payment Method   is required',
        }),
        date: joi_1.default.string().required().messages({
            'string.empty': 'Payment Date must be a string ',
            'any.required': 'Payment Date   is required',
        }),
        note: joi_1.default.string().optional().messages({
            'string.empty': 'Note must be a string',
        }),
    });
    const { error } = milestoneValidation.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ message: error.details.map(detail => detail.message).join(', ') });
        return;
    }
    next();
};
exports.validateUpdateMilestonePayment = validateUpdateMilestonePayment;
const validateRecurringJob = (req, res, next) => {
    const jobValidation = joi_1.default.object({
        jobId: joi_1.default.forbidden().messages({
            'any.unknown': 'Use PATCH /jobs/{jobId}/convert-to-recurring to convert an existing job',
        }),
        category: joi_1.default.string().required().messages({
            'string.empty': 'Category is required',
        }),
        service: joi_1.default.string().required().messages({
            'string.empty': 'Service is required',
        }),
        title: joi_1.default.string().required().messages({
            'string.empty': 'Title is required',
        }),
        description: joi_1.default.string().required().messages({
            'string.empty': 'Description is required',
        }),
        jobFiles: joi_1.default.array().items(joi_1.default.string()).messages({
            'string.base': 'Each job file must be a string (URL or file path)',
        }),
        duration: joi_1.default.object({
            number: joi_1.default.number().required().messages({
                'number.base': 'Duration number must be a number',
                'any.required': 'Duration number is required',
            }),
            period: joi_1.default.string()
                .valid(...Object.values(jobs_enum_1.JobPeriod))
                .required()
                .messages({
                'any.only': 'Invalid period, must be one of: ' + Object.values(jobs_enum_1.JobPeriod).join(', '),
                'any.required': 'Duration period is required',
            }),
        }).required(),
        location: joi_1.default.string().required().messages({
            'string.empty': 'Location is required',
        }),
        expertLevel: joi_1.default.string()
            .valid(...Object.values(jobs_enum_1.JobExpertLevel))
            .required()
            .messages({
            'any.only': 'Invalid expert level, must be one of: ' + Object.values(jobs_enum_1.JobExpertLevel).join(', '),
            'any.required': 'Expert level is required',
        }),
        milestones: joi_1.default.array().items(joi_1.default.object({
            timeFrame: joi_1.default.object({
                number: joi_1.default.number().required(),
                period: joi_1.default.string().valid(...Object.values(jobs_enum_1.JobPeriod)).required(),
            }).required(),
            achievement: joi_1.default.string().required(),
            amount: joi_1.default.number().required(),
        })).max(5).required(),
        budget: joi_1.default.number().required().messages({
            'number.base': 'Budget must be a number',
            'any.required': 'Budget is required for regular or direct jobs',
        }),
        achievementDetails: joi_1.default.string().messages({
            'string.empty': 'Achievement details must be a string',
        }),
        currency: joi_1.default.string().messages({
            'string.empty': 'Currency must be a string',
        }),
        artisan: joi_1.default.string().optional().messages({
            'string.base': 'Artisan must be a string',
        }),
        frequency: joi_1.default.string()
            .valid(...Object.values(jobs_enum_1.FrequencyEnum))
            .required()
            .messages({
            'any.only': 'Frequency, must be one of: ' + Object.values(jobs_enum_1.FrequencyEnum).join(', '),
            'any.required': 'Frequency  is required',
        }),
        startDate: joi_1.default.date().required().messages({
            'date.base': 'Start date must be a date',
            'any.required': 'Start date is required',
        }),
        endDate: joi_1.default.date().required().messages({
            'date.base': 'End date must be a date',
            'any.required': 'End date is required',
        }),
        reminderDates: joi_1.default.array().items(joi_1.default.object({
            day: joi_1.default.string()
        })),
    });
    const { error } = jobValidation.validate(req.body, { abortEarly: false });
    if (error) {
        const errorMessages = error.details.map((detail) => detail.message);
        res.status(400).json({ errors: errorMessages });
        return;
    }
    next();
};
exports.validateRecurringJob = validateRecurringJob;
const validateConvertJobToRecurring = (req, res, next) => {
    const schema = joi_1.default.object({
        frequency: joi_1.default.string().valid(...Object.values(jobs_enum_1.FrequencyEnum)).required(),
        startDate: joi_1.default.date().iso().required(),
        endDate: joi_1.default.date().iso().greater(joi_1.default.ref('startDate')).required().messages({
            'date.greater': 'End date must be after start date',
        }),
        reminderDates: joi_1.default.array().items(joi_1.default.object({
            day: joi_1.default.date().iso().required(),
        })).default([]),
    });
    const { error, value } = schema.validate(req.body, { abortEarly: false });
    if (error) {
        res.status(400).json({ errors: error.details.map(detail => detail.message) });
        return;
    }
    const startDate = new Date(value.startDate);
    const endDate = new Date(value.endDate);
    const invalidReminder = value.reminderDates.some((item) => {
        const day = new Date(item.day);
        return day < startDate || day > endDate;
    });
    if (invalidReminder) {
        res.status(400).json({ errors: ['Reminder dates must fall between startDate and endDate'] });
        return;
    }
    req.body = value;
    next();
};
exports.validateConvertJobToRecurring = validateConvertJobToRecurring;
const validateCancelJob = (req, res, next) => {
    const schema = joi_1.default.object({
        reason: joi_1.default.string().trim().min(5).max(1000).required().messages({
            'string.empty': 'Cancellation reason is required',
            'string.min': 'Cancellation reason must be at least 5 characters long',
            'string.max': 'Cancellation reason cannot exceed 1000 characters',
            'any.required': 'Cancellation reason is required',
        }),
    });
    const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
    if (error) {
        res.status(400).json({ errors: error.details.map((detail) => detail.message) });
        return;
    }
    req.body = value;
    next();
};
exports.validateCancelJob = validateCancelJob;
