import { NextFunction, Request, Response } from "express";
import Joi from "joi";

export const validateReviewDetailsRequest = (req: Request, res: Response, next: NextFunction) => {
  const paramsSchema = Joi.object({
    type: Joi.string().valid("user", "expert", "material").required(),
    targetId: Joi.string().hex().length(24).required(),
  });
  const querySchema = Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(50).default(10),
    sortBy: Joi.string().valid("newest", "mostRelevant").default("newest"),
  });
  const paramsResult = paramsSchema.validate(req.params, { abortEarly: false });
  const queryResult = querySchema.validate(req.query, { abortEarly: false, convert: true });
  const errors = [...(paramsResult.error?.details || []), ...(queryResult.error?.details || [])];

  if (errors.length) {
    res.status(400).json({
      code: 400,
      status: "fail",
      message: errors.map((detail) => detail.message).join(", "),
    });
    return;
  }

  req.params = paramsResult.value;
  req.query = queryResult.value;
  next();
};
