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
exports.saveUserProfile = exports.buildProfilePayload = exports.getProfileContextService = exports.resolveExpertContext = exports.deleteUser = exports.fetchPublicUserReviews = exports.fetchPublicUserDetails = exports.findUserWithoutPhoneNumberDetailsById = exports.findUserWithoutDetailsById = exports.findUserUsingUniqueIdEmailUserId = exports.verifyUser = exports.fetchAllUsersAdmin = exports.fetchAllUsersAdminDashboard = exports.fetchUserMutedBusinesses = exports.fetchUserMutedJobs = exports.findSpecificUser = exports.findUserByEmailOrUserNameDirectJob = exports.findUserByEmailOrUserName = exports.findUserByUniqueId = exports.findUserByIdWithPassword = exports.findUserByUserName = exports.updateUserById = exports.findTokenService = exports.findUserByIdForBusiness = exports.findCurrentUserProfileById = exports.findCurrentUserById = exports.createUser = exports.findUserByIdAlone = exports.findUserById = exports.findUserByEmail = void 0;
const users_model_1 = __importDefault(require("../models/users.model"));
const business_model_1 = __importDefault(require("../models/business.model"));
const mongoose_1 = require("mongoose");
const validation_helper_1 = require("../helpers/validation.helper");
const error_1 = require("../errors/error");
const project_model_1 = __importDefault(require("../models/project.model"));
const jobs_model_1 = __importDefault(require("../models/jobs.model"));
const project_enum_1 = require("../enums/project.enum");
const jobs_enum_1 = require("../enums/jobs.enum");
const reviewService = __importStar(require("./review.service"));
const findUserByEmail = async (email) => {
    return await users_model_1.default.findOne({ email: email.toLowerCase().trim() });
};
exports.findUserByEmail = findUserByEmail;
const findUserById = async (id) => {
    return await users_model_1.default.findById(id, { password: 0 })
        .populate('wallets')
        .populate('subscription');
};
exports.findUserById = findUserById;
const findUserByIdAlone = async (id) => {
    return await users_model_1.default.findById(id, { password: 0 });
};
exports.findUserByIdAlone = findUserByIdAlone;
const createUser = async (data) => {
    return await users_model_1.default.create(data);
};
exports.createUser = createUser;
const findCurrentUserById = async (id) => {
    return await users_model_1.default.findById(id).select("firstName lastName uniqueId email languages isProfileComplete isVerified isEmailVerified");
};
exports.findCurrentUserById = findCurrentUserById;
const findCurrentUserProfileById = async (id) => {
    return await users_model_1.default.findById(id)
        .select('firstName lastName userName uniqueId email gender countryCode mobile languages houseAddress city state country bio displayImage businesses isProfileComplete isVerified isEmailVerified role status level isPrimeMember requestedVerification createdAt updatedAt')
        .populate('businesses', 'businessName uniqueId services displayImage expertType isVerified');
};
exports.findCurrentUserProfileById = findCurrentUserProfileById;
const findUserByIdForBusiness = async (id) => {
    return await users_model_1.default.findById(id).select('isProfileComplete firstName lastName mobile countryCode languages houseAddress city state country bio displayImage');
};
exports.findUserByIdForBusiness = findUserByIdForBusiness;
const findTokenService = async (registrationOtp) => {
    const tokenData = await users_model_1.default.findOne({ registrationOtp: registrationOtp });
    if (!tokenData)
        return null;
    if (tokenData.otpExpiresAt && tokenData.otpExpiresAt.getTime() < Date.now()) {
        return null;
    }
    return tokenData;
};
exports.findTokenService = findTokenService;
const updateUserById = async (id, data) => {
    return await users_model_1.default.findByIdAndUpdate(id, { $set: { ...data } }, { new: true });
};
exports.updateUserById = updateUserById;
const findUserByUserName = async (userName) => {
    return await users_model_1.default.findOne({ userName: userName });
};
exports.findUserByUserName = findUserByUserName;
const findUserByIdWithPassword = async (id) => {
    return await users_model_1.default.findById(id);
};
exports.findUserByIdWithPassword = findUserByIdWithPassword;
const findUserByUniqueId = async (id) => {
    return await users_model_1.default.findOne({ uniqueId: id });
};
exports.findUserByUniqueId = findUserByUniqueId;
const findUserByEmailOrUserName = async (email, userName) => {
    return await users_model_1.default.findOne({ $or: [{ email }, { userName }] });
};
exports.findUserByEmailOrUserName = findUserByEmailOrUserName;
const findUserByEmailOrUserNameDirectJob = async (user) => {
    return await users_model_1.default.findOne({ $or: [{ email: user }, { userName: user }] });
};
exports.findUserByEmailOrUserNameDirectJob = findUserByEmailOrUserNameDirectJob;
const findSpecificUser = async (query) => {
    return await users_model_1.default.findOne({
        $or: [{ userName: query }, { email: query }],
    }).select('-password');
};
exports.findSpecificUser = findSpecificUser;
const fetchUserMutedJobs = async (userId) => {
    return users_model_1.default.findById(userId).select('mutedJobs').lean();
};
exports.fetchUserMutedJobs = fetchUserMutedJobs;
const fetchUserMutedBusinesses = async (userId) => {
    return users_model_1.default.findById(userId).select('mutedBusinesses').lean();
};
exports.fetchUserMutedBusinesses = fetchUserMutedBusinesses;
const fetchAllUsersAdminDashboard = async () => {
    return await users_model_1.default.countDocuments();
};
exports.fetchAllUsersAdminDashboard = fetchAllUsersAdminDashboard;
const fetchAllUsersAdmin = async (page, limit, q, search) => {
    const skip = (page - 1) * limit;
    let query = {};
    if (q === "verified") {
        query.isVerified = true;
    }
    else if (q === "requestVerification") {
        query.isVerified = false;
        query.requestedVerification = true;
    }
    if (search && search.trim() !== '') {
        const searchRegex = new RegExp(search, 'i');
        query.$or = [
            { fullName: searchRegex },
            { email: searchRegex },
            { userName: searchRegex },
            { gender: searchRegex },
            { location: searchRegex },
            { uniqueId: searchRegex },
        ];
    }
    const totalUsers = await users_model_1.default.countDocuments(query);
    const users = await users_model_1.default.find(query)
        .skip(skip)
        .limit(limit);
    return { users, totalUsers };
};
exports.fetchAllUsersAdmin = fetchAllUsersAdmin;
const verifyUser = async (userId) => {
    return await users_model_1.default.findByIdAndUpdate(userId, { $set: { isVerified: true } }, { new: true });
};
exports.verifyUser = verifyUser;
const findUserUsingUniqueIdEmailUserId = async (identifier) => {
    return await users_model_1.default.findOne({
        $or: [
            { _id: identifier },
            { username: identifier },
            { uniqueId: identifier },
        ],
    });
};
exports.findUserUsingUniqueIdEmailUserId = findUserUsingUniqueIdEmailUserId;
const findUserWithoutDetailsById = async (id) => {
    return await users_model_1.default.findById(id, { password: 0 });
};
exports.findUserWithoutDetailsById = findUserWithoutDetailsById;
const findUserWithoutPhoneNumberDetailsById = async (id) => {
    return await users_model_1.default.findById(id, { password: 0,
        number1: 0,
        number2: 0,
        whatsAppNo: 0,
        registrationOtp: 0,
        email: 0,
        otpExpiresAt: 0,
        passwordResetOtp: 0,
        googleId: 0,
        accessToken: 0,
        businesses: 0,
        mutedJobs: 0,
        wallets: 0,
        role: 0,
        invitedUsers: 0,
        subscription: 0,
        requestedVerification: 0,
        comparedBusinesses: 0,
        comparedProducts: 0,
        accountDetails: 0,
        sharedCount: 0,
        mutedBusinesses: 0,
        isEmailVerified: 0,
        createdAt: 0,
        updatedAt: 0,
    });
};
exports.findUserWithoutPhoneNumberDetailsById = findUserWithoutPhoneNumberDetailsById;
const publicUserFields = [
    'firstName', 'middleName', 'lastName', 'userName', 'uniqueId', 'gender',
    'languages', 'houseAddress', 'city', 'state', 'country', 'bio', 'level',
    'membership', 'displayImage', 'isPrimeMember', 'isVerified',
    'isProfileComplete', 'status', 'createdAt', 'updatedAt',
].join(' ');
const fetchPublicUserDetails = async (id) => {
    const user = await users_model_1.default.findById(id).select(publicUserFields).lean();
    if (!user)
        throw new error_1.NotFoundError('User not found');
    const businesses = await business_model_1.default.find({ userId: id })
        .select('businessName uniqueId services address city state country businessAddress businessCity businessState businessCountry displayImage businessImages startingPrice rateUnit currency noticePeriod expertType isVerified yearFounded businessDescription')
        .sort({ createdAt: -1 })
        .lean();
    const businessIds = businesses.map((business) => business._id);
    const [completedJobsAsArtisan, completedJobsAsOwner, reviews] = await Promise.all([
        project_model_1.default.countDocuments({ user: id, status: project_enum_1.ProjectStatusEnum.completed }),
        jobs_model_1.default.countDocuments({
            userId: id,
            $or: [{ status: jobs_enum_1.JobStatusEnum.complete }, { isClosed: true }],
        }),
        reviewService.fetchReviewsForUser(id, businessIds, 1, 3, 'newest', 'all'),
    ]);
    const fullName = [user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ').trim()
        || user.userName
        || null;
    const experienceLevel = {
        one: 'apprentice',
        two: 'junior',
        three: 'intermediate',
        four: 'senior',
    }[String(user.level)] || user.level || null;
    return {
        ...user,
        fullName,
        experienceLevel,
        businesses,
        businessesCount: businesses.length,
        completedJobs: completedJobsAsArtisan,
        completedJobsAsArtisan,
        completedJobsAsOwner,
        averageRating: reviews.averageRating,
        totalReviews: reviews.totalReviews,
        ratingDistribution: reviews.ratingDistribution,
        ratingBreakdown: reviews.ratingBreakdown,
        reviews: reviews.reviews,
        reviewSummary: {
            averageRating: reviews.averageRating,
            averageCommunicationRating: reviews.averageCommunicationRating,
            recommendationPercentage: reviews.recommendationPercentage,
            totalReviews: reviews.totalReviews,
            ratingDistribution: reviews.ratingDistribution,
            ratingBreakdown: reviews.ratingBreakdown,
        },
    };
};
exports.fetchPublicUserDetails = fetchPublicUserDetails;
const fetchPublicUserReviews = async (id, page, limit, sortBy, type) => {
    const user = await users_model_1.default.findById(id).select('_id').lean();
    if (!user)
        throw new error_1.NotFoundError('User not found');
    const businessIds = await business_model_1.default.find({ userId: id }).distinct('_id');
    return reviewService.fetchReviewsForUser(id, businessIds, page, limit, sortBy, type);
};
exports.fetchPublicUserReviews = fetchPublicUserReviews;
const deleteUser = async (userId) => {
    return await users_model_1.default.findByIdAndDelete(userId);
};
exports.deleteUser = deleteUser;
const resolveExpertContext = async (userId, forceNewBusiness = false) => {
    const user = await users_model_1.default.findById(userId).select('isProfileComplete businesses');
    if (!user)
        throw new Error('User not found');
    const hasBusiness = user.businesses && user.businesses.length > 0;
    const profileComplete = user.isProfileComplete === true;
    if (!hasBusiness && !profileComplete)
        return 'FIRST_JOIN';
    if (forceNewBusiness && profileComplete)
        return 'NEW_BUSINESS';
    if (hasBusiness && !profileComplete)
        return 'SETTINGS_FIRST';
    return 'SETTINGS_UPDATE';
};
exports.resolveExpertContext = resolveExpertContext;
const getProfileContextService = async (userId, forceNewBusiness = false) => {
    const userObjectId = new mongoose_1.Types.ObjectId(userId);
    const context = await (0, exports.resolveExpertContext)(userObjectId, forceNewBusiness);
    let prefill = {};
    if (context === 'NEW_BUSINESS') {
        const user = await users_model_1.default.findById(userObjectId).select('firstName lastName mobile countryCode languages houseAddress city state country bio displayImage');
        if (user) {
            prefill = {
                firstName: user.firstName,
                lastName: user.lastName,
                mobile: user.mobile,
                countryCode: user.countryCode,
                languages: user.languages || [],
                houseAddress: user.houseAddress,
                city: user.city,
                state: user.state,
                country: user.country,
                bio: user.bio,
                displayImage: user.displayImage,
            };
        }
    }
    return { context, prefill };
};
exports.getProfileContextService = getProfileContextService;
const pick = (v) => v !== undefined && v.trim() !== '' ? v.trim() : undefined;
const buildProfilePayload = (dto) => {
    const userSet = {};
    const businessSet = {};
    const firstName = pick(dto.firstName);
    const lastName = pick(dto.lastName);
    const countryCode = pick(dto.countryCode);
    const mobile = pick(dto.mobile);
    const languages = Array.isArray(dto.languages) ? dto.languages.map(pick).filter((v) => !!v) : [];
    const houseAddress = pick(dto.houseAddress);
    const city = pick(dto.city);
    const state = pick(dto.state);
    const country = pick(dto.country);
    const bio = pick(dto.bio);
    const displayImage = pick(dto.displayImage);
    if (firstName) {
        userSet.firstName = firstName;
        businessSet.firstName = firstName;
    }
    if (lastName) {
        userSet.lastName = lastName;
        businessSet.lastName = lastName;
    }
    if (countryCode) {
        userSet.countryCode = countryCode;
    }
    if (mobile) {
        userSet.mobile = mobile;
        businessSet.phoneNumber = mobile;
    }
    if (languages.length > 0) {
        userSet.languages = languages;
        businessSet.languages = languages;
    }
    if (houseAddress) {
        userSet.houseAddress = houseAddress;
        businessSet.address = houseAddress;
    }
    if (city) {
        userSet.city = city;
        businessSet.city = city;
        businessSet.businessCity = city;
    }
    if (state) {
        userSet.state = state;
        businessSet.state = state;
        businessSet.businessState = state;
    }
    if (country) {
        userSet.country = country;
        businessSet.country = country;
        businessSet.businessCountry = country;
    }
    if (bio) {
        userSet.bio = bio;
        businessSet.bio = bio;
    }
    if (displayImage) {
        userSet.displayImage = displayImage;
        businessSet.displayImage = displayImage;
    }
    return { userSet, businessSet };
};
exports.buildProfilePayload = buildProfilePayload;
const saveUserProfile = async (userId, dto, files) => {
    try {
        const userObjectId = new mongoose_1.Types.ObjectId(userId);
        const user = await users_model_1.default.findById(userObjectId).select('isProfileComplete');
        if (!user)
            throw new error_1.NotFoundError('User not found');
        const isFirstTime = !user.isProfileComplete;
        if (isFirstTime)
            (0, validation_helper_1.assertAllProfileFieldsPresent)(dto);
        if (files && files['profileImage'] && files['profileImage'][0]) {
            dto.displayImage = files['profileImage'][0].path;
        }
        const { userSet } = (0, exports.buildProfilePayload)(dto);
        if (isFirstTime)
            userSet.isProfileComplete = true;
        const updatedUser = await users_model_1.default.findByIdAndUpdate(userObjectId, { $set: userSet }, { new: true, runValidators: true }).select('-password -registrationOtp -passwordResetOtp -otpExpiresAt');
        if (!updatedUser)
            throw new error_1.NotFoundError('User not found');
        return { isFirstTime, user: updatedUser };
    }
    catch (error) {
        console.error(`Error in saveUserProfile: ${error instanceof Error ? error.message : String(error)}`);
        throw new Error(`Failed to save user profile: ${error instanceof Error ? error.message : String(error)}`);
    }
};
exports.saveUserProfile = saveUserProfile;
