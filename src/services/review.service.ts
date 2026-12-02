import Review from "../models/review.model";
import mongoose from "mongoose";
import { BadRequestError, NotFoundError } from "../errors/error";

export const addReview = async(payload: any)=>{
    return await Review.create(payload);
  };

export const isUserReviewed = async(productId: string, userId: string)=>{
    return await Review.findOne({userId: userId, productId:productId});
  };
export const isReviewedbyUser = async(businessId: string, userId: string)=>{
    return await Review.findOne({userId: userId, businessId: businessId});
  };
export const findJobOwnerReview = async (jobId: string, reviewerId: string, ownerId: string) =>
  Review.findOne({ jobId, userId: reviewerId, reviewedUserId: ownerId });

/**
 * Toggle the authenticated user's helpful/not-helpful vote on a review that
 * was written about a job owner. Product and business reviews must use their
 * own review endpoints so a review id cannot accidentally cross scopes.
 */
export const toggleUserReviewHelpful = async (
  reviewId: string,
  userId: string,
  isHelpful: boolean,
) => {
  const review = await Review.findById(reviewId);
  if (!review) {
    throw new NotFoundError("Review not found");
  }
  if (!review.reviewedUserId) {
    throw new BadRequestError("This review is not a user review");
  }

  const voterId = new mongoose.Types.ObjectId(userId);
  const helpfulUsers = review.helpfulUsers || [];
  const notHelpfulUsers = review.notHelpfulUsers || [];
  const isInHelpful = helpfulUsers.some((id: mongoose.Types.ObjectId) => id.equals(voterId));
  const isInNotHelpful = notHelpfulUsers.some((id: mongoose.Types.ObjectId) => id.equals(voterId));

  if (isHelpful) {
    review.notHelpfulUsers = notHelpfulUsers.filter(
      (id: mongoose.Types.ObjectId) => !id.equals(voterId),
    );
    review.helpfulUsers = isInHelpful
      ? helpfulUsers.filter((id: mongoose.Types.ObjectId) => !id.equals(voterId))
      : [...helpfulUsers, voterId];
  } else {
    review.helpfulUsers = helpfulUsers.filter(
      (id: mongoose.Types.ObjectId) => !id.equals(voterId),
    );
    review.notHelpfulUsers = isInNotHelpful
      ? notHelpfulUsers.filter((id: mongoose.Types.ObjectId) => !id.equals(voterId))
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
    isHelpful: review.helpfulUsers.some((id: mongoose.Types.ObjectId) => id.equals(voterId)),
    isNotHelpful: review.notHelpfulUsers.some((id: mongoose.Types.ObjectId) => id.equals(voterId)),
  };
};

export const buildRatingBreakdown = (
  distribution: Record<string | number, unknown> = {},
  suppliedTotal?: number,
) => {
  const counts = [5, 4, 3, 2, 1].reduce<Record<number, number>>((result, rating) => {
    const value = Number(distribution[rating] ?? distribution[String(rating)] ?? 0);
    result[rating] = Number.isFinite(value) && value > 0 ? value : 0;
    return result;
  }, {} as Record<number, number>);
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

export const buildReviewPagination = (page: number, limit: number, total: number) => {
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

export const fetchReviewsForBusiness = async (
  businessId: string,
  page = 1,
  limit = 4,
  sortBy: "mostRelevant" | "newest" = "newest",
) => {
  const pageNumber = Math.max(1, Number(page) || 1);
  const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
  const skip = (pageNumber - 1) * limitNumber;

  const matchStage = { businessId: new mongoose.Types.ObjectId(businessId) };
  const sortStage: Record<string, 1 | -1> = sortBy === "mostRelevant"
    ? { helpfulCount: -1, createdAt: -1 }
    : { createdAt: -1 };

  const [result] = await Review.aggregate([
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
  const reviews = (summary.reviews || []).map(normalizeBusinessReview);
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
  const ratingBreakdown = buildRatingBreakdown(ratingDistribution, numberOfRatings);
  const pagination = buildReviewPagination(pageNumber, limitNumber, numberOfRatings);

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

export const fetchReviewsForUser = async (
  userId: string,
  businessIds: Array<string | mongoose.Types.ObjectId> = [],
  page = 1,
  limit = 10,
  sortBy: "mostRelevant" | "newest" = "newest",
  type: "all" | "expert" | "job_owner" = "all",
) => {
  const pageNumber = Math.max(1, Number(page) || 1);
  const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const normalizedBusinessIds = businessIds.map((id) => new mongoose.Types.ObjectId(String(id)));
  const expertScope = normalizedBusinessIds.length
    ? { businessId: { $in: normalizedBusinessIds } }
    : { businessId: { $in: [] } };
  const ownerScope = { reviewedUserId: userObjectId };
  const matchStage: Record<string, unknown> = type === "expert"
    ? expertScope
    : type === "job_owner"
      ? ownerScope
      : { $or: [expertScope, ownerScope] };
  const sortStage: Record<string, 1 | -1> = sortBy === "mostRelevant"
    ? { helpfulCount: -1, createdAt: -1 }
    : { createdAt: -1 };

  const [result] = await Review.aggregate([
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
    ratingBreakdown: buildRatingBreakdown(ratingDistribution, totalReviews),
    reviews: (result?.reviews || []).map(normalizeBusinessReview),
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

export const normalizeBusinessReview = (review: any) => {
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

export const fetchReviewForProduct = async (
  productId: string,
  page = 1,
  limit = 4,
  search?: string,
  sortBy: "mostRelevant" | "newest" = "newest",
) => {
  const pageNumber = Math.max(1, Number(page) || 1);
  const limitNumber = Math.min(50, Math.max(1, Number(limit) || 10));
  const skip = (pageNumber - 1) * limitNumber;

  const matchStage: any = { productId: new mongoose.Types.ObjectId(productId) };

  // If search param is provided, filter reviews by comment
  if (search) {
    matchStage.comment = { $regex: search, $options: "i" };
  }

  return await Review.aggregate([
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
