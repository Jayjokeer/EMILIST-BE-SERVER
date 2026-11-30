"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateReviewDetailsRequest = void 0;
const joi_1 = __importDefault(require("joi"));
const validateReviewDetailsRequest = (req, res, next) => {
    const paramsSchema = joi_1.default.object({
        type: joi_1.default.string().valid("user", "expert", "material").required(),
        targetId: joi_1.default.string().hex().length(24).required(),
    });
    const querySchema = joi_1.default.object({
        page: joi_1.default.number().integer().min(1).default(1),
        limit: joi_1.default.number().integer().min(1).max(50).default(10),
        sortBy: joi_1.default.string().valid("newest", "mostRelevant").default("newest"),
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
exports.validateReviewDetailsRequest = validateReviewDetailsRequest;
