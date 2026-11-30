import Joi from 'joi';
import { Request, Response, NextFunction } from 'express';
import { PaymentMethodEnum, WalletEnum } from '../enums/transaction.enum';
import { TargetEnum } from '../enums/target.enum';
import { PromotionTargetEnum } from '../enums/suscribtion.enum';

export const validateSubscriptionPayment = (req: Request, res: Response, next: NextFunction) => {
  const subscriptionPaymentValidation = Joi.object({
    planId: Joi.string().required().messages({
      "string.base": "Plan ID must be a string",
      "string.empty": "Plan ID is required",
    }),
    paymentMethod: Joi.string()
    .valid(...Object.values(PaymentMethodEnum))
    .required()
    .messages({
      "string.base": "Payment Method must be a string",
      "any.only": "Payment Method must be one of: Card, Wallet, or bankTransfer",
      "string.empty": "Payment Method is required",
    }),
    durationType: Joi.string()
    .valid(...Object.values(TargetEnum))
    .required()
    .messages({
      "string.base": "Duration must be a string",
      "any.only": "Duration must be one of: monthly or yearly",
      "string.empty": "Duration is required",
    }),
    currency: Joi.string()
    .valid(...Object.values(WalletEnum))
    .required()
    .messages({
      'string.base': 'Currency must be a string',
      'any.only': 'Currency must be one of the allowed values',
      'string.empty': 'Currency is required',
    }),
    isRenew: Joi.boolean().required().messages({
        "boolean.base": "isRenew must be a boolean",
        "boolean.empty": "isRenew is required",
    }),
    redirectUrl: Joi.string().uri().required().messages({
        'string.base': 'Redirect URL must be a string',
        'string.uri': 'Redirect URL must be a valid URL',
        'string.empty': 'Redirect URL is required',
    }),
  });

  const { error } = subscriptionPaymentValidation.validate(req.body, { abortEarly: false });

  if (error) {
    const errorMessages = error.details.map((detail) => detail.message);
    res.status(400).json({ errors: errorMessages });
    return;
  }
  next();
};

export const promoteJobAndBusinessValidation = (req: Request, res: Response, next: NextFunction) =>{
 const promoteJobAndBusinessSchema = Joi.object({
  target: Joi.string()
    .valid(...Object.values(PromotionTargetEnum))
    .default(PromotionTargetEnum.anybody)
    .messages({
      'any.only': `Target must be one of: ${Object.values(PromotionTargetEnum).join(', ')}`,
      'any.required': 'Target is required',
    }),
  startDate: Joi.date()
    .iso()
    .messages({
      'date.base': 'Start Date must be a valid date',
      'any.required': 'Start Date is required',
    }),
  endDate: Joi.date()
    .iso()
    .messages({
      'date.base': 'End Date must be a valid date',
      'any.required': 'End Date is required',
    }),
  type: Joi.string()
    .valid('job', 'expert', 'service', 'material', 'product')
    .required()
    .messages({
      'any.only': 'Type must be one of: job, expert, material',
      'any.required': 'Type is required',
    }),
  expectedClicks: Joi.number()
    .integer()
    .min(1)
    .messages({
      'number.base': 'Expected clicks must be a number',
      'number.min': 'Expected clicks must be at least 1',
      'any.required': 'Expected clicks is required',
    }),
  duration: Joi.number().integer().valid(7, 14, 30),
  durationDays: Joi.number().integer().valid(7, 14, 30),
}).custom((value, helpers) => {
  const hasDuration = value.duration != null || value.durationDays != null;
  const hasLegacyClickBudget = value.startDate && value.endDate && value.expectedClicks;
  if (!hasDuration && !hasLegacyClickBudget) {
    return helpers.error('any.custom');
  }
  return value;
}).messages({
  'any.custom': 'Provide duration (7, 14, or 30 days), or provide startDate, endDate, and expectedClicks',
});
const { error, value } = promoteJobAndBusinessSchema.validate(req.body, { abortEarly: false });

if (error) {
  const errorMessages = error.details.map((detail) => detail.message);
  res.status(400).json({ errors: errorMessages });
  return;
}
req.body = value;
next();
};

export const validatePromotionPayment = (req: Request, res: Response, next: NextFunction) => {
  const schema = Joi.object({
    paymentMethod: Joi.string().valid(PaymentMethodEnum.wallet, PaymentMethodEnum.card).required(),
    currency: Joi.string().valid(...Object.values(WalletEnum)).required(),
    redirectUrl: Joi.when('paymentMethod', {
      is: PaymentMethodEnum.card,
      then: Joi.string().uri().required(),
      otherwise: Joi.string().uri().optional(),
    }),
  });
  const { error, value } = schema.validate(req.body, { abortEarly: false });
  if (error) {
    res.status(400).json({ errors: error.details.map(detail => detail.message) });
    return;
  }
  req.body = value;
  next();
};
