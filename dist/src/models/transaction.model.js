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
Object.defineProperty(exports, "__esModule", { value: true });
const mongoose_1 = __importStar(require("mongoose"));
const transaction_enum_1 = require("../enums/transaction.enum");
const suscribtion_enum_1 = require("../enums/suscribtion.enum");
const transactionSchema = new mongoose_1.Schema({
    userId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Users', required: true },
    type: { type: String, enum: transaction_enum_1.TransactionType, required: true },
    amount: { type: Number, required: true },
    // Immutable currency and conversion snapshot captured when the transaction is initiated.
    amountInCurrency: { type: Number },
    amountInNaira: { type: Number },
    amountInDollar: { type: Number },
    nairaRateAtTransaction: { type: Number },
    dollarRateAtTransaction: { type: Number },
    currencyRateToNgnAtTransaction: { type: Number },
    exchangeRateCapturedAt: { type: Date },
    description: { type: String },
    balanceAfter: { type: Number },
    balanceBefore: { type: Number },
    status: { type: String, enum: transaction_enum_1.TransactionEnum, default: transaction_enum_1.TransactionEnum.pending },
    recieverId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Users' },
    dateCompleted: { type: Date },
    cartId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Cart' },
    jobId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Jobs' },
    milestoneId: { type: mongoose_1.Schema.Types.ObjectId },
    reference: { type: String },
    paymentMethod: { type: String, enum: transaction_enum_1.PaymentMethodEnum, required: true },
    adminApproval: { type: Boolean, default: false },
    transferReceipt: { type: String, default: null },
    walletId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Wallet' },
    paymentService: { type: String, enum: transaction_enum_1.PaymentServiceEnum },
    currency: { type: String, enum: transaction_enum_1.WalletEnum },
    isSettled: { type: Boolean, default: false },
    orderId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Order' },
    serviceType: { type: String, enum: transaction_enum_1.ServiceEnum },
    planId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Plan' },
    vat: { type: Number },
    durationType: { type: String, enum: suscribtion_enum_1.SubscriptionPeriodEnum },
    verificationId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Verification' },
    promotionId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'Promotion' },
    // === Wallet / payout fields ===
    counterparty: { type: String, trim: true },
    bankAccountId: { type: mongoose_1.Schema.Types.ObjectId, ref: 'BankAccount' },
    transferCode: { type: String },
    isRefunded: { type: Boolean, default: false },
}, { timestamps: true });
// Idempotency guard for Paystack webhook deliveries (sparse: docs without a
// reference are not indexed)
transactionSchema.index({ reference: 1 }, { unique: true, sparse: true });
transactionSchema.index({ userId: 1, createdAt: -1 });
exports.default = mongoose_1.default.model('Transaction', transactionSchema);
