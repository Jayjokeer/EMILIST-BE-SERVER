import { Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { catchAsync } from "../errors/error-handler";
import { successResponse } from "../helpers/success-response";
import * as reviewDetailsService from "../services/review-details.service";

export const fetchReviewDetailsController = catchAsync(async (req: Request, res: Response) => {
  const { type, targetId } = req.params;
  const { page = 1, limit = 10, sortBy = "newest" } = req.query;
  const data = await reviewDetailsService.fetchReviewDetails(
    type as reviewDetailsService.ReviewTargetType,
    String(targetId),
    Number(page),
    Number(limit),
    sortBy as reviewDetailsService.ReviewSort,
  );

  return successResponse(res, StatusCodes.OK, data);
});
