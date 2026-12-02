"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchReviewForProduct = exports.normalizeBusinessReview = exports.fetchReviewsForUser = exports.fetchReviewsForBusiness = exports.buildReviewPagination = exports.buildRatingBreakdown = exports.toggleUserReviewHelpful = exports.findJobOwnerReview = exports.isReviewedbyUser = exports.isUserReviewed = exports.addReview = void 0;
const review_model_1 = __importDefault(require("../models/review.model"));
const mongoose_1 = __importDefault(require("mongoose"));
const error_1 = require("../errors/error");
const addReview = async (payload) => {
    return await review_model_1.default.create(payload);
};
exports.addReview = addReview;
const isUserReviewed = async (productId, userId) => {
    return await review_model_1.default.findOne({ userId: userId, productId: productId });
};
exports.isUserReviewed = isUserReviewed;
const isReviewedbyUser = async (businessId, userId) => {
    return await review_model_1.default.findOne({ userId: userId, businessId: businessId });
};
exports.isReviewedbyUser = isReviewedbyUser;
const findJobOwnerReview = async (jobId, reviewerId, ownerId) => review_model_1.default.findOne({ jobId, userId: reviewerId, reviewedUserId: ownerId });
exports.findJobOwnerReview = findJobOwnerReview;
/**
 * Toggle the authenticated user's helpful/not-helpful vote on a review that
 * was written about a job owner. Product and business reviews must use their
 * own review endpoints so a review id cannot accidentally cross scopes.
 */
const toggleUserReviewHelpful = async (reviewId, userId, isHelpful) => {
    const review = await review_model_1.default.findById(reviewId);
    if (!review) {
        throw new error_1.NotFoundError("Review not found");
    }
    if (!review.reviewedUserId) {
        throw new error_1.BadRequestError("This review is not a user review");
    }
    const voterId = new mongoose_1.default.Types.ObjectId(userId);
    const helpfulUsers = review.helpfulUsers || [];
    const notHelpfulUsers = review.notHelpfulUsers || [];
    const isInHelpful = helpfulUsers.some((id) => id.equals(voterId));
    const isInNotHelpful = notHelpfulUsers.some((id) => id.equals(voterId));
    if (isHelpful) {
        review.notHelpfulUsers = notHelpfulUsers.filter((id) => !id.equals(voterId));
        review.helpfulUsers = isInHelpful
            ? helpfulUsers.filter((id) => !id.equals(voterId))
            : [...helpfulUsers, voterId];
    }
    else {
        review.helpfulUsers = helpfulUsers.filter((id) => !id.equals(voterId));
        review.notHelpfulUsers = isInNotHelpful
            ? notHelpfulUsers.filter((id) => !id.equals(voterId))
            : [...notHelpfulUsers, voterId];
    }
    review.helpfulCount = review.helpfulUsers.length;
    review.notHelpfulCount = review.notHelpfulUsers.length;
    await review.save();
    return {
        reviewId: review._id,
        reviewType: "user",
        reviewedUserId: review.reviewedUserId,
        helpfulCount: review.helpfulCount,
        notHelpfulCount: review.notHelpfulCount,
        isHelpful: review.helpfulUsers.some((id) => id.equals(voterId)),
        isNotHelpful: review.notHelpfulUsers.some((id) => id.equals(voterId)),
    };
};
exports.toggleUserReviewHelpful = toggleUserReviewHelpful;
const buildRatingBreakdown = (distribution = {}, suppliedTotal) => {
    const counts = [5, 4, 3, 2, 1].reduce((result, rating) => {
        const value = Number(distribution[rating] ?? distribution[String(rating)] ?? 0);
        result[rating] = Number.isFinite(value) && value > 0 ? value : 0;
        return result;
    }, {});
    const calculatedTotal = Object.values(counts).reduce((sum, count) => sum + count, 0);
    const totalReviews = Number.isFinite(Number(suppliedTotal))
        ? Math.max(0, Number(suppliedTotal))
        : calculatedTotal;
    return [5, 4, 3, 2, 1].map((rating) => ({
        rating,
        label: `${rating} ${rating === 1 ? "Star" : "Stars"}`,
        count: counts[rating],
        percentage: totalReviews > 0
            ? Number(((counts[rating] / totalReviews) * 100).toFixed(2))
            : 0,
    }));
};
exports.buildRatingBreakdown = buildRatingBreakdown;
const buildReviewPagination = (page, limit, total) => {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 10));
    const safeTotal = Math.max(0, Number(total) || 0);
    const pages = Math.ceil(safeTotal / safeLimit);
    return {
        page: safePage,
        limit: safeLimit,
        total: safeTotal,
        pages,
        hasNextPage: safePage < pages,
        hasPreviousPage: safePage > 1,
    };
};
exports.buildReviewPagination = buildReviewPagination;
const fetchReviewsForBusiness = async (businessId, page = 1, limit = 4, sortBy = "newest") => {
    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
    const skip = (pageNumber - 1) * limitNumber;
    const matchStage = { businessId: new mongoose_1.default.Types.ObjectId(businessId) };
    const sortStage = sortBy === "mostRelevant"
        ? { helpfulCount: -1, createdAt: -1 }
        : { createdAt: -1 };
    const [result] = await review_model_1.default.aggregate([
        { $match: matchStage },
        {
            $facet: {
                stats: [
                    {
                        $group: {
                            _id: null,
                            averageRating: { $avg: "$rating" },
                            numberOfRatings: { $sum: 1 },
                            fiveStar: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
                            fourStar: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
                            threeStar: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
                            twoStar: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
                            oneStar: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
                            averageCommunicationRating: { $avg: "$rateCommunication" },
                            recommendedCount: { $sum: { $cond: ["$isRecommendVendor", 1, 0] } },
                        },
                    },
                ],
                reviews: [
                    { $sort: sortStage },
                    { $skip: skip },
                    { $limit: limitNumber },
                    {
                        $lookup: {
                            from: "users",
                            localField: "userId",
                            foreignField: "_id",
                            as: "user",
                        },
                    },
                    { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
                    {
                        $lookup: {
                            from: "businesses",
                            localField: "businessId",
                            foreignField: "_id",
                            as: "business",
                        },
                    },
                    { $unwind: { path: "$business", preserveNullAndEmptyArrays: true } },
                    {
                        $lookup: {
                            from: "jobs",
                            localField: "jobId",
                            foreignField: "_id",
                            as: "job",
                        },
                    },
                    { $unwind: { path: "$job", preserveNullAndEmptyArrays: true } },
                    {
                        $project: {
                            _id: 1,
                            rating: 1,
                            comment: 1,
                            rateCommunication: 1,
                            isRecommendVendor: 1,
                            helpfulCount: 1,
                            notHelpfulCount: 1,
                            createdAt: 1,
                            updatedAt: 1,
                            "user._id": 1,
                            "user.firstName": 1,
                            "user.lastName": 1,
                            "user.userName": 1,
                            "user.displayImage": 1,
                            "business._id": 1,
                            "business.businessName": 1,
                            "business.uniqueId": 1,
                            "business.displayImage": 1,
                            "job._id": 1,
                            "job.title": 1,
                            "job.status": 1,
                        },
                    },
                ],
            },
        },
        {
            $project: {
                averageRating: { $round: [{ $ifNull: [{ $arrayElemAt: ["$stats.averageRating", 0] }, 0] }, 1] },
                numberOfRatings: { $ifNull: [{ $arrayElemAt: ["$stats.numberOfRatings", 0] }, 0] },
                averageCommunicationRating: { $round: [{ $ifNull: [{ $arrayElemAt: ["$stats.averageCommunicationRating", 0] }, 0] }, 1] },
                recommendedCount: { $ifNull: [{ $arrayElemAt: ["$stats.recommendedCount", 0] }, 0] },
                ratingDistribution: {
                    5: { $ifNull: [{ $arrayElemAt: ["$stats.fiveStar", 0] }, 0] },
                    4: { $ifNull: [{ $arrayElemAt: ["$stats.fourStar", 0] }, 0] },
                    3: { $ifNull: [{ $arrayElemAt: ["$stats.threeStar", 0] }, 0] },
                    2: { $ifNull: [{ $arrayElemAt: ["$stats.twoStar", 0] }, 0] },
                    1: { $ifNull: [{ $arrayElemAt: ["$stats.oneStar", 0] }, 0] },
                },
                reviews: 1,
            },
        },
    ]);
    const summary = result || {
        averageRating: 0,
        numberOfRatings: 0,
        averageCommunicationRating: 0,
        recommendedCount: 0,
        ratingDistribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
        reviews: [],
    };
    const numberOfRatings = Number(summary.numberOfRatings || 0);
    const reviews = (summary.reviews || []).map(exports.normalizeBusinessReview);
    const ratingDistribution = {
        5: Number(summary.ratingDistribution?.[5] || 0),
        4: Number(summary.ratingDistribution?.[4] || 0),
        3: Number(summary.ratingDistribution?.[3] || 0),
        2: Number(summary.ratingDistribution?.[2] || 0),
        1: Number(summary.ratingDistribution?.[1] || 0),
    };
    const averageRating = Number(summary.averageRating || 0);
    const averageCommunicationRating = Number(summary.averageCommunicationRating || 0);
    const recommendationPercentage = numberOfRatings > 0
        ? Number(((Number(summary.recommendedCount || 0) / numberOfRatings) * 100).toFixed(2))
        : 0;
    const ratingBreakdown = (0, exports.buildRatingBreakdown)(ratingDistribution, numberOfRatings);
    const pagination = (0, exports.buildReviewPagination)(pageNumber, limitNumber, numberOfRatings);
    return {
        averageRating,
        averageCommunicationRating,
        serviceAsSeen: recommendationPercentage,
        recommendationPercentage,
        numberOfRatings,
        totalReviews: numberOfRatings,
        ratingDistribution,
        ratingBreakdown,
        reviewSummary: {
            totalReviews: numberOfRatings,
            averageRating,
            averageCommunicationRating,
            recommendationPercentage,
            ratingDistribution,
            ratingBreakdown,
        },
        reviews,
        pagination,
        filters: { sortBy },
        // Legacy pagination fields retained for existing frontend clients.
        currentPage: pageNumber,
        totalPages: pagination.pages,
        limit: limitNumber,
    };
};
exports.fetchReviewsForBusiness = fetchReviewsForBusiness;
const fetchReviewsForUser = async (userId, businessIds = [], page = 1, limit = 10, sortBy = "newest", type = "all") => {
    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
    const userObjectId = new mongoose_1.default.Types.ObjectId(userId);
    const normalizedBusinessIds = businessIds.map((id) => new mongoose_1.default.Types.ObjectId(String(id)));
    const expertScope = normalizedBusinessIds.length
        ? { businessId: { $in: normalizedBusinessIds } }
        : { businessId: { $in: [] } };
    const ownerScope = { reviewedUserId: userObjectId };
    const matchStage = type === "expert"
        ? expertScope
        : type === "job_owner"
            ? ownerScope
            : { $or: [expertScope, ownerScope] };
    const sortStage = sortBy === "mostRelevant"
        ? { helpfulCount: -1, createdAt: -1 }
        : { createdAt: -1 };
    const [result] = await review_model_1.default.aggregate([
        { $match: matchStage },
        {
            $facet: {
                stats: [{
                        $group: {
                            _id: null,
                            averageRating: { $avg: "$rating" },
                            numberOfRatings: { $sum: 1 },
                            fiveStar: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
                            fourStar: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
                            threeStar: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
                            twoStar: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
                            oneStar: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
                            averageCommunicationRating: { $avg: "$rateCommunication" },
                            recommendedCount: { $sum: { $cond: ["$isRecommendVendor", 1, 0] } },
                        },
                    }],
                reviews: [
                    { $sort: sortStage },
                    { $skip: (pageNumber - 1) * limitNumber },
                    { $limit: limitNumber },
                    {
                        $lookup: {
                            from: "users",
                            localField: "userId",
                            foreignField: "_id",
                            as: "user",
                        },
                    },
                    { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
                    {
                        $project: {
                            _id: 1,
                            rating: 1,
                            comment: 1,
                            rateCommunication: 1,
                            isRecommendVendor: 1,
                            helpfulCount: 1,
                            notHelpfulCount: 1,
                            businessId: 1,
                            jobId: 1,
                            projectId: 1,
                            createdAt: 1,
                            updatedAt: 1,
                            reviewType: {
                                $cond: [{ $ne: [{ $ifNull: ["$businessId", null] }, null] }, "expert", "job_owner"],
                            },
                            "user._id": 1,
                            "user.firstName": 1,
                            "user.lastName": 1,
                            "user.userName": 1,
                            "user.displayImage": 1,
                        },
                    },
                ],
            },
        },
    ]);
    const stats = result?.stats?.[0] || {};
    const totalReviews = Number(stats.numberOfRatings || 0);
    const ratingDistribution = {
        5: Number(stats.fiveStar || 0),
        4: Number(stats.fourStar || 0),
        3: Number(stats.threeStar || 0),
        2: Number(stats.twoStar || 0),
        1: Number(stats.oneStar || 0),
    };
    return {
        averageRating: Number(Number(stats.averageRating || 0).toFixed(1)),
        averageCommunicationRating: Number(Number(stats.averageCommunicationRating || 0).toFixed(1)),
        recommendationPercentage: totalReviews > 0
            ? Number(((Number(stats.recommendedCount || 0) / totalReviews) * 100).toFixed(2))
            : 0,
        totalReviews,
        ratingDistribution,
        ratingBreakdown: (0, exports.buildRatingBreakdown)(ratingDistribution, totalReviews),
        reviews: (result?.reviews || []).map(exports.normalizeBusinessReview),
        pagination: {
            page: pageNumber,
            limit: limitNumber,
            total: totalReviews,
            pages: Math.ceil(totalReviews / limitNumber),
            hasNextPage: pageNumber * limitNumber < totalReviews,
            hasPreviousPage: pageNumber > 1,
        },
        filters: { sortBy, type },
    };
};
exports.fetchReviewsForUser = fetchReviewsForUser;
const normalizeBusinessReview = (review) => {
    const user = review?.user || null;
    const fullName = user
        ? [user.firstName, user.lastName].filter(Boolean).join(" ").trim()
            || user.userName
            || "Emilist user"
        : "Emilist user";
    const displayImage = user?.displayImage || null;
    const comment = review?.comment || "";
    return {
        ...review,
        comment,
        note: comment,
        reviewedAt: review?.createdAt || null,
        user: user ? {
            _id: user._id,
            firstName: user.firstName || null,
            lastName: user.lastName || null,
            fullName,
            userName: user.userName || null,
            displayImage,
            profileImage: displayImage,
        } : {
            _id: null,
            firstName: null,
            lastName: null,
            fullName,
            userName: null,
            displayImage: null,
            profileImage: null,
        },
    };
};
exports.normalizeBusinessReview = normalizeBusinessReview;
const fetchReviewForProduct = async (productId, page = 1, limit = 4, search, sortBy = "newest") => {
    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
    const skip = (pageNumber - 1) * limitNumber;
    const matchStage = { productId: new mongoose_1.default.Types.ObjectId(productId) };
    // If search param is provided, filter reviews by comment
    if (search) {
        matchStage.comment = { $regex: search, $options: "i" };
    }
    return await review_model_1.default.aggregate([
        { $match: matchStage },
        {
            $facet: {
                stats: [
                    {
                        $group: {
                            _id: null,
                            averageRating: { $avg: "$rating" },
                            numberOfRatings: { $sum: 1 },
                            fiveStar: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } },
                            fourStar: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
                            threeStar: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
                            twoStar: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
                            oneStar: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
                        },
                    },
                ],
                reviews: [
                    { $sort: sortBy === "mostRelevant" ? { helpfulCount: -1, createdAt: -1 } : { createdAt: -1 } },
                    { $skip: skip },
                    { $limit: limitNumber },
                    {
                        $lookup: {
                            from: "users",
                            localField: "userId",
                            foreignField: "_id",
                            as: "user",
                        },
                    },
                    { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
                    {
                        $project: {
                            _id: 1,
                            rating: 1,
                            comment: 1,
                            helpfulCount: 1,
                            notHelpfulCount: 1,
                            helpfulUsers: 1,
                            notHelpfulUsers: 1,
                            createdAt: 1,
                            updatedAt: 1,
                            "user._id": 1,
                            "user.firstName": 1,
                            "user.lastName": 1,
                            "user.userName": 1,
                            "user.displayImage": 1,
                        },
                    },
                ],
            },
        },
        {
            $project: {
                averageRating: { $round: [{ $ifNull: [{ $arrayElemAt: ["$stats.averageRating", 0] }, 0] }, 1] },
                numberOfRatings: { $ifNull: [{ $arrayElemAt: ["$stats.numberOfRatings", 0] }, 0] },
                ratingDistribution: {
                    5: { $ifNull: [{ $arrayElemAt: ["$stats.fiveStar", 0] }, 0] },
                    4: { $ifNull: [{ $arrayElemAt: ["$stats.fourStar", 0] }, 0] },
                    3: { $ifNull: [{ $arrayElemAt: ["$stats.threeStar", 0] }, 0] },
                    2: { $ifNull: [{ $arrayElemAt: ["$stats.twoStar", 0] }, 0] },
                    1: { $ifNull: [{ $arrayElemAt: ["$stats.oneStar", 0] }, 0] },
                },
                reviews: 1,
            },
        },
    ]);
};
exports.fetchReviewForProduct = fetchReviewForProduct;
