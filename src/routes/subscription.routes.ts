import { Router, Request, Response } from "express";
import * as subscrbtionController from "../controllers/subcribtion.controller";
import { adminAuth, userAuth } from "../middlewares/current-user";
import { promoteJobAndBusinessValidation, validatePromotionPayment, validateSubscriptionPayment } from "../validations/subscription.validation";
import * as planController from "../controllers/plan.controller";

const router = Router();

router.route("/get-user-subscription").get(userAuth,subscrbtionController.getUserSubscription); 
router.route("/get-all-user-subscriptions").get(userAuth,subscrbtionController.getAllUsersSubscription); 
router.route("/subscribe-plan").post(userAuth, validateSubscriptionPayment, subscrbtionController.subscribeToPlan);
router.route("/create-plan").post(adminAuth, planController.createPlanController);
router.route("/get-plans").get(planController.getPlansController);
router.route("/promote/:id").post(userAuth,promoteJobAndBusinessValidation, subscrbtionController.promoteJobAndBusinessController);
router.route("/promotions/:promotionId/pay").post(userAuth, validatePromotionPayment, subscrbtionController.payForPromotionController);
export { router as SubscribeRoute };
