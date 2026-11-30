import BankAccount from "../models/bank-account.model";
import { BadRequestError, NotFoundError } from "../errors/error";
import { createTransferRecipient, fetchBanks, resolveBankAccount } from "../utils/paystack";
import { ServiceEnum, TransactionEnum, WalletEnum } from "../enums/transaction.enum";
import Transaction from "../models/transaction.model";

// Standard payout-account shape used across responses
export const serializeBankAccount = (account: any) => ({
  bankAccountId: account._id,
  bankName: account.bankName,
  bankCode: account.bankCode,
  accountNumber: account.accountNumber,
  accountName: account.accountName,
  currency: account.currency,
  isDefault: account.isDefault,
});

export const addBankAccount = async (
  userId: string,
  bankCode: string,
  accountNumber: string,
  currency: WalletEnum = WalletEnum.NGN
) => {
  const duplicate = await BankAccount.findOne({ userId, bankCode, accountNumber });
  if (duplicate) throw new BadRequestError("This bank account has already been added");

  // Resolve the account on Paystack so we store the verified account name
  const resolved = await resolveBankAccount(accountNumber, bankCode);
  const banks = await fetchBanks(currency);
  const bank = banks.find((b: any) => String(b.code) === String(bankCode));
  if (!bank) throw new BadRequestError("Unknown bank code");

  // Transfer recipient is created once and reused for every payout
  const recipientCode = await createTransferRecipient(resolved.accountName, accountNumber, bankCode, currency);

  const hasDefault = await BankAccount.exists({ userId, isDefault: true });
  const account = await BankAccount.create({
    userId,
    bankName: bank.name,
    bankCode,
    accountNumber,
    accountName: resolved.accountName,
    recipientCode,
    currency,
    isDefault: !hasDefault,
  });
  return account;
};

export const fetchUserBankAccounts = async (userId: string) => {
  return await BankAccount.find({ userId }).sort({ isDefault: -1, createdAt: -1 });
};

export const fetchBankAccountById = async (userId: string, bankAccountId: string) => {
  const account = await BankAccount.findOne({ _id: bankAccountId, userId });
  if (!account) throw new NotFoundError("Bank account not found");
  return account;
};

export const getDefaultBankAccount = async (userId: string) => {
  return (await BankAccount.findOne({ userId, isDefault: true })) || (await BankAccount.findOne({ userId }).sort({ createdAt: -1 }));
};

export const updateBankAccount = async (
  userId: string,
  bankAccountId: string,
  updates: { bankCode?: string; accountNumber?: string; currency?: WalletEnum; isDefault?: boolean }
) => {
  const account = await fetchBankAccountById(userId, bankAccountId);
  const bankCode = updates.bankCode ?? account.bankCode;
  const accountNumber = updates.accountNumber ?? account.accountNumber;
  const currency = updates.currency ?? account.currency as WalletEnum;
  const identityChanged = bankCode !== account.bankCode || accountNumber !== account.accountNumber || currency !== account.currency;

  if (identityChanged) {
    const duplicate = await BankAccount.findOne({
      _id: { $ne: account._id }, userId, bankCode, accountNumber,
    });
    if (duplicate) throw new BadRequestError("This bank account has already been added");

    const resolved = await resolveBankAccount(accountNumber, bankCode);
    const banks = await fetchBanks(currency);
    const bank = banks.find((item: any) => String(item.code) === String(bankCode));
    if (!bank) throw new BadRequestError("Unknown bank code");

    account.bankCode = bankCode;
    account.accountNumber = accountNumber;
    account.currency = currency;
    account.bankName = bank.name;
    account.accountName = resolved.accountName;
    account.recipientCode = await createTransferRecipient(resolved.accountName, accountNumber, bankCode, currency);
  }

  if (updates.isDefault === true) {
    await BankAccount.updateMany({ userId, _id: { $ne: account._id } }, { $set: { isDefault: false } });
    account.isDefault = true;
  } else if (updates.isDefault === false && account.isDefault) {
    const replacement = await BankAccount.findOne({ userId, _id: { $ne: account._id } }).sort({ createdAt: -1 });
    if (replacement) {
      account.isDefault = false;
      replacement.isDefault = true;
      await replacement.save();
    }
  }

  await account.save();
  return account;
};

export const deleteBankAccount = async (userId: string, bankAccountId: string) => {
  const account = await fetchBankAccountById(userId, bankAccountId);
  const activeWithdrawal = await Transaction.exists({
    userId,
    bankAccountId: account._id,
    serviceType: ServiceEnum.withdrawal,
    status: { $in: [TransactionEnum.pending, TransactionEnum.processing] },
  });
  if (activeWithdrawal) throw new BadRequestError("This bank account has a pending withdrawal and cannot be deleted");

  const wasDefault = account.isDefault;
  await account.deleteOne();
  if (wasDefault) {
    const replacement = await BankAccount.findOne({ userId }).sort({ createdAt: -1 });
    if (replacement) {
      replacement.isDefault = true;
      await replacement.save();
    }
  }
  return account;
};
