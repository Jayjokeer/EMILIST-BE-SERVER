import Business from "../models/business.model";
import Product from "../models/product.model";
import Users from "../models/users.model";
import { NotFoundError } from "../errors/error";
import * as reviewService from "./review.service";

export type ReviewTargetType = "user" | "expert" | "material";
export type ReviewSort = "newest" | "mostRelevant";

const emptyDistribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

const targetName = (...parts: unknown[]) => parts.filter(Boolean).join(" ").trim() || null;

export const fetchReviewDetails = async (
  type: ReviewTargetType,
  targetId: string,
  page = 1,
  limit = 10,
  sortBy: ReviewSort = "newest",
) => {
  if (type === "user") {
    const user: any = await Users.findById(targetId)
      .select("firstName middleName lastName userName uniqueId displayImage level")
      .lean();
    if (!user) throw new NotFoundError("User not found");

    const data = await reviewService.fetchReviewsForUser(
      targetId,
      [],
      page,
      limit,
      sortBy,
      "job_owner",
    );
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
    const business: any = await Business.findById(targetId)
      .select("businessName firstName lastName uniqueId displayImage expertType services")
      .lean();
    if (!business) throw new NotFoundError("Expert business not found");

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

  const product: any = await Product.findById(targetId)
    .select("name slug brand images currency price userId")
    .lean();
  if (!product) throw new NotFoundError("Material not found");

  const [aggregated] = await reviewService.fetchReviewForProduct(
    targetId,
    page,
    limit,
    undefined,
    sortBy,
  );
  const distribution = {
    5: Number(aggregated?.ratingDistribution?.[5] || 0),
    4: Number(aggregated?.ratingDistribution?.[4] || 0),
    3: Number(aggregated?.ratingDistribution?.[3] || 0),
    2: Number(aggregated?.ratingDistribution?.[2] || 0),
    1: Number(aggregated?.ratingDistribution?.[1] || 0),
  };
  const totalReviews = Number(aggregated?.numberOfRatings || 0);
  const averageRating = Number(aggregated?.averageRating || 0);
  const ratingBreakdown = reviewService.buildRatingBreakdown(
    aggregated ? distribution : emptyDistribution,
    totalReviews,
  );
  const pagination = reviewService.buildReviewPagination(page, limit, totalReviews);
  const reviews = (aggregated?.reviews || []).map(reviewService.normalizeBusinessReview);
  const primaryImage = product.images?.find((image: any) => image.isPrimary)?.imageUrl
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
