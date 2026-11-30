import { NextFunction, Request, Response } from "express";
import { StatusCodes } from "http-status-codes";
import { JwtPayload } from "jsonwebtoken";
import { catchAsync } from "../errors/error-handler";
import { successResponse } from "../helpers/success-response";
import * as walletService from "../services/wallet.services";
import { BadRequestError, NotFoundError } from "../errors/error";
import * as transactionService from "../services/transaction.service";
import { fetchBanks, generatePaystackPaymentLink, verifyPaystackPayment } from "../utils/paystack";
import * as bankAccountService from "../services/bank-account.service";
import { PaymentMethodEnum, PaymentServiceEnum, ServiceEnum, TransactionEnum, TransactionType, WalletEnum } from "../enums/transaction.enum";
import * as userService from "../services/auth.service";

export const createWalletController = catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user._id;
  const {currency, isDefault} = req.body;

 const data = await walletService.createNewWallet(userId, currency, isDefault); 
 const user = await userService.findUserById(userId);
 user?.wallets?.push(data._id);
 await user?.save()
    return successResponse(res, StatusCodes.CREATED, data);
  });

export const initiateWalletFunding =  catchAsync(async (req: JwtPayload, res: Response) => {
    const userId = req.user._id;
  const {currency, amount, paymentMethod, walletId, redirectUrl} = req.body;
  const wallet = await walletService.findWallet(userId, currency, walletId);

  if (!wallet) throw new NotFoundError('Wallet not found');
  if (paymentMethod === PaymentMethodEnum.card && currency !== WalletEnum.NGN) {
    throw new BadRequestError("Card funding currently supports NGN only");
  }
  if (paymentMethod === PaymentMethodEnum.card && !redirectUrl) {
    throw new BadRequestError("redirectUrl is required for card payments");
  }
  const transactionPayload = {
    userId,
    type: TransactionType.CREDIT,
    amount,
    description: `Wallet funding via ${paymentMethod}`,
    paymentMethod: paymentMethod,
    reference: paymentMethod === PaymentMethodEnum.card ? `PS-${Date.now()}${Math.random().toString(36).slice(2, 6).toUpperCase()}` : `BT-${Date.now()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    recieverId: userId,
    balanceBefore: wallet.balance,
    walletId,
    currency,
    serviceType: ServiceEnum.walletFunding,
  };
const transaction = await transactionService.createTransaction(transactionPayload);
  if (paymentMethod === PaymentMethodEnum.card && currency === WalletEnum.NGN ) {
    transaction.paymentService = PaymentServiceEnum.paystack;
    const paymentLink = await generatePaystackPaymentLink(transaction.reference, amount, req.user.email, redirectUrl);
    await transaction.save();
    const data = {
      authorizationUrl: paymentLink,
      reference: transaction.reference,
      transactionId: transaction._id,
      amount: transaction.amount,
      currency: transaction.currency,
      status: transaction.status,
    };
    return successResponse(res, StatusCodes.CREATED, data);
  }else{
    if (req.file) {
      transaction.transferReceipt = req.file.path;
   };
    await transaction.save();
    return successResponse(res, StatusCodes.CREATED, "Wallet funding initiated successfully");
  }
  });

  export const verifyBankTransferWalletFunding =  catchAsync(async (req: JwtPayload, res: Response) => {
    const {transactionId, status} = req.body;
    if (!transactionId) throw new BadRequestError("transactionId is required");
    if (!["Approved", "Declined"].includes(status)) {
      throw new BadRequestError("status must be Approved or Declined");
    }

    const transaction = await transactionService.fetchSingleTransaction(transactionId);
     if (!transaction || transaction.paymentMethod !== PaymentMethodEnum.bankTransfer) {
      throw new NotFoundError('Transaction not found or not a bank transfer');
    }
    const wallet = await walletService.findWallet(String(transaction.userId), transaction.currency, transaction.walletId);
    if(!wallet){
      throw new NotFoundError("Wallet not found!")
    };
    if (transaction.status === TransactionEnum.completed) {
      throw new BadRequestError('Transaction is already completed');
    }
    if (transaction.status === TransactionEnum.declined) {
      throw new BadRequestError('Transaction is already declined');
    }
  
    transaction.adminApproval = true;
  
    if(status === "Approved"){
      const creditedWallet = await walletService.creditWalletFunding(
        String(transaction.walletId),
        transaction.amount,
        String(transaction.reference)
      );
      transaction.status = TransactionEnum.completed;
      transaction.adminApproval = true;
      transaction.balanceAfter = creditedWallet.balance;
      await transaction.save();
    }else if (status === "Declined"){
      transaction.status = TransactionEnum.declined;
      await transaction.save();
    }

    return successResponse(res, StatusCodes.OK, {
      transactionId: transaction._id,
      status: transaction.status,
      amount: transaction.amount,
      currency: transaction.currency,
      walletId: transaction.walletId,
      balance: status === "Approved" ? transaction.balanceAfter : wallet.balance,
    });
  });

// === Wallet management ===

export const fetchWalletsController = catchAsync(async (req: JwtPayload, res: Response) => {
  const wallets = await walletService.fetchUserWallets(req.user._id);
  const data = {
    wallets: wallets.map((wallet: any) => ({
      walletId: wallet._id,
      balance: wallet.balance,
      currency: wallet.currency,
      isDefault: wallet.isDefault,
      createdAt: wallet.createdAt,
    })),
  };
  return successResponse(res, StatusCodes.OK, data);
});

// Powers the wallet dashboard card: selected wallet (dropdown), balance,
// "+ Add wallet" options, "Withdraw Funds" / "Fund Wallet" actions, and the
// Bank / A/C No payout row. Defaults to the user's default wallet.
export const fetchWalletOverviewController = catchAsync(async (req: JwtPayload, res: Response) => {
  const { walletId, currency } = req.query;
  const { wallet, wallets, bankAccount } = await walletService.fetchWalletOverview(
    req.user._id,
    walletId ? String(walletId) : undefined,
    currency ? (String(currency).toUpperCase() as WalletEnum) : undefined
  );

  return successResponse(res, StatusCodes.OK, {
    wallet: {
      walletId: wallet._id,
      balance: wallet.balance,
      currency: wallet.currency,
      isDefault: wallet.isDefault,
      createdAt: wallet.createdAt,
    },
    wallets: wallets.map((entry: any) => ({
      walletId: entry._id,
      balance: entry.balance,
      currency: entry.currency,
      isDefault: entry.isDefault,
      createdAt: entry.createdAt,
    })),
    bankAccount: bankAccount ? bankAccountService.serializeBankAccount(bankAccount) : null,
  });
});

export const fetchWalletDetailController = catchAsync(async (req: JwtPayload, res: Response) => {
  const { wallet, bankAccount } = await walletService.fetchWalletDetail(req.user._id, req.params.walletId);
  const data = {
    walletId: wallet._id,
    balance: wallet.balance,
    currency: wallet.currency,
    isDefault: wallet.isDefault,
    createdAt: wallet.createdAt,
    bankAccount: bankAccount ? bankAccountService.serializeBankAccount(bankAccount) : null,
  };
  return successResponse(res, StatusCodes.OK, data);
});

export const setDefaultWalletController = catchAsync(async (req: JwtPayload, res: Response) => {
  const wallet = await walletService.setDefaultWallet(req.user._id, req.params.walletId);
  return successResponse(res, StatusCodes.OK, {
    walletId: wallet!._id,
    balance: wallet!.balance,
    currency: wallet!.currency,
    isDefault: wallet!.isDefault,
  });
});

// === Funding helpers ===

export const fetchPaymentMethodsController = catchAsync(async (req: JwtPayload, res: Response) => {
  const data = {
    paymentMethods: [
      { id: PaymentMethodEnum.card, name: "Card", description: "Pay with your card via Paystack" },
      { id: PaymentMethodEnum.bankTransfer, name: "BankTransfer", description: "Fund via manual bank transfer with receipt" },
    ],
  };
  return successResponse(res, StatusCodes.OK, data);
});

// Bank list (code + name) for the add-bank-account screen
export const fetchBanksController = catchAsync(async (req: JwtPayload, res: Response) => {
  const banks = await fetchBanks("NGN");
  return successResponse(res, StatusCodes.OK, {
    banks: banks.map((bank: any) => ({ bankCode: bank.code, bankName: bank.name })),
  });
});

// === Payout bank accounts ===

export const fetchBankAccountsController = catchAsync(async (req: JwtPayload, res: Response) => {
  const accounts = await bankAccountService.fetchUserBankAccounts(req.user._id);
  return successResponse(res, StatusCodes.OK, {
    bankAccounts: accounts.map((account: any) => bankAccountService.serializeBankAccount(account)),
  });
});

export const addBankAccountController = catchAsync(async (req: JwtPayload, res: Response) => {
  const { bankCode, accountNumber, currency } = req.body;
  const account = await bankAccountService.addBankAccount(req.user._id, bankCode, accountNumber, currency);
  return successResponse(res, StatusCodes.CREATED, bankAccountService.serializeBankAccount(account));
});

export const fetchBankAccountController = catchAsync(async (req: JwtPayload, res: Response) => {
  const account = await bankAccountService.fetchBankAccountById(req.user._id, req.params.bankAccountId);
  return successResponse(res, StatusCodes.OK, bankAccountService.serializeBankAccount(account));
});

export const updateBankAccountController = catchAsync(async (req: JwtPayload, res: Response) => {
  const account = await bankAccountService.updateBankAccount(req.user._id, req.params.bankAccountId, req.body);
  return successResponse(res, StatusCodes.OK, bankAccountService.serializeBankAccount(account));
});

export const deleteBankAccountController = catchAsync(async (req: JwtPayload, res: Response) => {
  await bankAccountService.deleteBankAccount(req.user._id, req.params.bankAccountId);
  return successResponse(res, StatusCodes.OK, { message: "Bank account deleted successfully" });
});

// === Withdrawals (admin approval required before payout) ===

export const withdrawFundsController = catchAsync(async (req: JwtPayload, res: Response) => {
  const userId = req.user._id;
  const { amount, currency, bankAccountId, walletId } = req.body;

  const bankAccount = await bankAccountService.fetchBankAccountById(userId, bankAccountId);
  const { wallet, balanceBefore } = await walletService.debitWalletForWithdrawal(userId, currency, amount, walletId);

  try {
    const transaction = await transactionService.createTransaction({
      userId,
      type: TransactionType.DEBIT,
      amount,
      description: `Withdrawal to ${bankAccount.bankName} ${bankAccount.accountNumber}`,
      counterparty: `${bankAccount.bankName} - ${bankAccount.accountName}`,
      paymentMethod: PaymentMethodEnum.bankTransfer,
      reference: `WD-${Date.now()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      balanceBefore,
      balanceAfter: wallet.balance,
      walletId: wallet._id,
      bankAccountId: bankAccount._id,
      currency,
      serviceType: ServiceEnum.withdrawal,
      status: TransactionEnum.pending,
    });
    return successResponse(res, StatusCodes.CREATED, {
      transactionId: transaction._id,
      reference: transaction.reference,
      amount: transaction.amount,
      currency: transaction.currency,
      status: transaction.status,
      balance: wallet.balance,
      counterparty: transaction.counterparty,
    });
  } catch (error) {
    // Release the hold if the transaction record fails to persist
    wallet.balance += amount;
    await wallet.save();
    throw error;
  }
});


 
