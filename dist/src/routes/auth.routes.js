"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthRoute = void 0;
const express_1 = require("express");
const authController = __importStar(require("../controllers/auth.controller"));
const current_user_1 = require("../middlewares/current-user");
const image_upload_1 = require("../utils/image-upload");
const passport_1 = __importDefault(require("passport"));
const auth_validation_1 = require("../validations/auth.validation");
const paymentController = __importStar(require("../controllers/payment.controller"));
const frontend_origin_1 = require("../utils/frontend-origin");
const router = (0, express_1.Router)();
exports.AuthRoute = router;
router.route("/").get((req, res) => {
    res.json({ message: "Welcome to Emilist" });
});
//unprotected routes
router.route("/sign-up").post(auth_validation_1.validateRegisterUser, authController.registerUserController);
router.route("/login").post(auth_validation_1.validateLoginUser, authController.loginController);
router.route("/verify-email").post(auth_validation_1.validateVerifyEmail, authController.verifyEmailController);
router.route("/forgot-password").post(auth_validation_1.validateForgetPassword, authController.forgetPasswordController);
router.route("/verify-password-otp").post(auth_validation_1.validatePasswordOtp, authController.verifyPasswordOtpController);
router.route("/reset-password").post(auth_validation_1.validateResetPassword, authController.resetPasswordController);
router.route("/admin-triggered-password-reset").post(auth_validation_1.validateAdminTriggeredPasswordReset, authController.adminTriggeredPasswordResetController);
//file uploads
router.route("/upload-image").post(image_upload_1.singleUpload, authController.uploadImage);
router.route("/upload-files").post(image_upload_1.multipleUpload, authController.uploadMultipleFiles);
router.route("/resend-otp").post(authController.resendVerificationOtpController);
router.get('/google', (req, res, next) => {
    const frontendOrigin = (0, frontend_origin_1.resolveFrontendOrigin)(req.query.origin || req.query.returnOrigin || req.get('origin'));
    req.session.oauthFrontendOrigin = frontendOrigin;
    passport_1.default.authenticate('google', {
        scope: ['profile', 'email'],
        session: false,
    })(req, res, next);
});
router.get('/google/callback', (req, res, next) => {
    const oauthSession = req.session;
    const frontendOrigin = (0, frontend_origin_1.resolveFrontendOrigin)(oauthSession.oauthFrontendOrigin);
    passport_1.default.authenticate('google', { session: false }, (err, user) => {
        if (err || !user) {
            delete oauthSession.oauthFrontendOrigin;
            return res.redirect(`${frontendOrigin}/login`);
        }
        req.user = user;
        res.locals.oauthFrontendOrigin = frontendOrigin;
        delete oauthSession.oauthFrontendOrigin;
        next();
    })(req, res, next);
}, authController.googleRedirectController);
router.route("/add-click").patch(current_user_1.optionalUserAuth, authController.countClicksController);
router.route("/subscribe-newsletter").post(authController.subscribeNewsLetterController);
router.route("/user-details/:userId/reviews").get(auth_validation_1.validatePublicUserId, auth_validation_1.validatePublicUserReviewsQuery, authController.getUserReviewsController);
router.route("/user-details/:userId").get(auth_validation_1.validatePublicUserId, authController.getUserDetailsController);
//Protected routes
router.get("/log-out", current_user_1.userAuth, authController.logoutController);
router.post("/log-out", current_user_1.userAuth, authController.logoutController);
router.route("/update-profile").patch(current_user_1.userAuth, auth_validation_1.validateUpdateUser, image_upload_1.singleUpload, authController.updateUserController);
router.route("/change-password").patch(current_user_1.userAuth, auth_validation_1.validateChangePassword, authController.changePasswordController);
router.route("/current-user").get(current_user_1.userAuth, authController.currentUserController);
router.route("/user-review/:reviewId/helpful").post(current_user_1.userAuth, auth_validation_1.validateUserReviewHelpful, authController.toggleUserReviewHelpfulController);
router.route("/deactivate-user").patch(current_user_1.userAuth, authController.deactivateUserController);
router.route("/get-specific-user").get(current_user_1.userAuth, authController.findUserController);
router.route("/invite-user").get(current_user_1.userAuth, authController.inviteUserController);
router.route("/request-verificaton").get(current_user_1.userAuth, authController.requestVerificationController);
router.route("/insights").get(current_user_1.userAuth, authController.insightsController);
router.route("/update-account-details").patch(current_user_1.userAuth, auth_validation_1.validateUpdateAccountDetails, authController.updateAccountDetailsController);
router.route("/pay-for-verification").post(current_user_1.userAuth, auth_validation_1.validatePaymentForVerification, paymentController.payforVerificationController);
router.route("/delete-user/:userId").delete(current_user_1.userAuth, authController.deleteUserController);
router.route("/get-profile-context").get(current_user_1.userAuth, authController.getProfileContext);
router.route("/add-profile").post(current_user_1.userAuth, image_upload_1.singleUpload, authController.saveUserProfile);
