import { sub } from "date-fns";

export enum TransactionType {
    CREDIT = 'CREDIT',
    DEBIT = 'DEBIT',
  };
export enum WalletEnum{
    NGN= 'NGN',
    USD = 'USD',
    GBP = 'GBP',
    EUR = 'EUR',
    CAD = 'CAD',
};

export enum TransactionEnum {
    pending = 'pending',
    completed = 'completed',
    declined = 'declined',
    failed = 'failed',
    processing = 'processing',
};

export enum TransactionServiceEnum {
    material = 'material',
    job = 'job'
};

export enum PaymentMethodEnum {
    card= 'Card',
    bankTransfer = 'BankTransfer',
    wallet = 'Wallet'

};
export enum PaymentServiceEnum {
    paystack= 'Paystack',
    stripe = 'Stripe',
    // flutterwave = 'Flutterwave',
};

export enum ServiceEnum {
    job= 'Job',
    material = 'Material',
    walletFunding = 'Walletfunding',
    withdrawal = 'Withdrawal',
    subscription = 'Subscription',
    verification = 'verification',
    adminAdjustment = 'AdminAdjustment',
    promotion = 'Promotion',
};
