import mongoose from "mongoose";

export interface IPromotion extends mongoose.Document {
    jobId: mongoose.Types.ObjectId;
    businessId: mongoose.Types.ObjectId;
    productId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    type: 'job' | 'expert' | 'material';
    target: string;
    startDate: Date;
    endDate: Date;
    cost: number;
    clicks: number;
    costPerClick: number;
    expectedClicks?: number;
    durationDays?: number;
    costPerDay?: number;
    isActive: boolean;
    paymentStatus: 'pending' | 'paid';
  }
  
