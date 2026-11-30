import { Router } from "express";
import * as reviewController from "../controllers/review.controller";
import { validateReviewDetailsRequest } from "../validations/review.validation";

const router = Router();

router.get("/:type/:targetId", validateReviewDetailsRequest, reviewController.fetchReviewDetailsController);

export { router as ReviewRoute };
