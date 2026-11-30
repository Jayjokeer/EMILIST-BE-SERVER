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
exports.fetchReviewDetails = void 0;
const business_model_1 = __importDefault(require("../models/business.model"));
const product_model_1 = __importDefault(require("../models/product.model"));
const users_model_1 = __importDefault(require("../models/users.model"));
const error_1 = require("../errors/error");
const reviewService = __importStar(require("./review.service"));
const emptyDistribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
const targetName = (...parts) => parts.filter(Boolean).join(" ").trim() || null;
const fetchReviewDetails = async (type, targetId, page = 1, limit = 10, sortBy = "newest") => {
    if (type === "user") {
        const user = await users_model_1.default.findById(targetId)
            .select("firstName middleName lastName userName uniqueId displayImage level")
            .lean();
        if (!user)
            throw new error_1.NotFoundError("User not found");
        const data = await reviewService.fetchReviewsForUser(targetId, [], page, limit, sortBy, "job_owner");
        return {
            target: {
                type,
                id: String(user._id),
                name: targetName(user.firstName, user.middleName, user.lastName) || user.userName,
                image: user.displayImage || null,
                uniqueId: user.uniqueId || null,
                level: user.level || null,
            },
            ...data,
            reviewSummary: {
                totalReviews: data.totalReviews,
                averageRating: data.averageRating,
                averageCommunicationRating: data.averageCommunicationRating,
                recommendationPercentage: data.recommendationPercentage,
                ratingDistribution: data.ratingDistribution,
                ratingBreakdown: data.ratingBreakdown,
            },
            filters: { type, sortBy },
        };
    }
    if (type === "expert") {
        const business = await business_model_1.default.findById(targetId)
            .select("businessName firstName lastName uniqueId displayImage expertType services")
            .lean();
        if (!business)
            throw new error_1.NotFoundError("Expert business not found");
        const data = await reviewService.fetchReviewsForBusiness(targetId, page, limit, sortBy);
        return {
            target: {
                type,
                id: String(business._id),
                name: business.businessName || targetName(business.firstName, business.lastName),
                image: business.displayImage || null,
                uniqueId: business.uniqueId || null,
                expertType: business.expertType || null,
                services: business.services || [],
            },
            ...data,
            filters: { type, sortBy },
        };
    }
    const product = await product_model_1.default.findById(targetId)
        .select("name slug brand images currency price userId")
        .lean();
    if (!product)
        throw new error_1.NotFoundError("Material not found");
    const [aggregated] = await reviewService.fetchReviewForProduct(targetId, page, limit, undefined, sortBy);
    const distribution = {
        5: Number(aggregated?.ratingDistribution?.[5] || 0),
        4: Number(aggregated?.ratingDistribution?.[4] || 0),
        3: Number(aggregated?.ratingDistribution?.[3] || 0),
        2: Number(aggregated?.ratingDistribution?.[2] || 0),
        1: Number(aggregated?.ratingDistribution?.[1] || 0),
    };
    const totalReviews = Number(aggregated?.numberOfRatings || 0);
    const averageRating = Number(aggregated?.averageRating || 0);
    const ratingBreakdown = reviewService.buildRatingBreakdown(aggregated ? distribution : emptyDistribution, totalReviews);
    const pagination = reviewService.buildReviewPagination(page, limit, totalReviews);
    const reviews = (aggregated?.reviews || []).map(reviewService.normalizeBusinessReview);
    const primaryImage = product.images?.find((image) => image.isPrimary)?.imageUrl
        || product.images?.[0]?.imageUrl
        || null;
    return {
        target: {
            type,
            id: String(product._id),
            name: product.name,
            image: primaryImage,
            slug: product.slug || null,
            brand: product.brand || null,
            currency: product.currency || null,
            price: product.price ?? null,
            sellerId: product.userId ? String(product.userId) : null,
        },
        averageRating,
        averageCommunicationRating: null,
        recommendationPercentage: null,
        totalReviews,
        numberOfRatings: totalReviews,
        ratingDistribution: distribution,
        ratingBreakdown,
        reviewSummary: {
            totalReviews,
            averageRating,
            averageCommunicationRating: null,
            recommendationPercentage: null,
            ratingDistribution: distribution,
            ratingBreakdown,
        },
        reviews,
        pagination,
        filters: { type, sortBy },
    };
};
exports.fetchReviewDetails = fetchReviewDetails;
