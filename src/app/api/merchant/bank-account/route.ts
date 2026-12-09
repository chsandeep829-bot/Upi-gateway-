import { NextResponse } from "next/server";
import { createCipheriv, randomBytes } from "node:crypto";
import { getTurso } from "@/lib/turso";
import { verifyFirebaseBearer } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type BankDetailsInput = {
  accountNumber?: unknown;
  confirmAccountNumber?: unknown;
  ifsc?: unknown;
  accountHolderName?: unknown;
};

function errorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  const status = message === "UNAUTHORIZED" ? 401 : 400;
  return NextResponse.json(
    { error: status === 401 ? "Please sign in again." : message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function encryptAccountNumber(accountNumber: string) {
  const configured = process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
  if (!configured) throw new Error("Bank account encryption is not configured.");
  const key = Buffer.from(configured, "base64");
  if (key.length !== 32) throw new Error("BANK_ACCOUNT_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(accountNumber, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(".");
}

async function lookupIFSC(ifsc: string) {
  const response = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
    cache: "no-store"
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("IFSC lookup service is temporarily unavailable.");
  const data = await response.json() as Record<string, unknown>;
  if (String(data.IFSC || "").toUpperCase() !== ifsc) return null;
  return {
    bankName: String(data.BANK || ""),
    branchName: String(data.BRANCH || ""),
    city: String(data.CITY || ""),
    state: String(data.STATE || "")
  };
}

export async function GET(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const url = new URL(request.url);
    const ifsc = (url.searchParams.get("ifsc") || "").trim().toUpperCase();

    if (ifsc) {
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
        return NextResponse.json({ valid: false, error: "Enter a valid 11-character IFSC code." }, { status: 400 });
      }
      const branch = await lookupIFSC(ifsc);
      if (!branch) return NextResponse.json({ valid: false, error: "IFSC code was not found." }, { status: 404 });
      return NextResponse.json({ valid: true, ...branch }, { headers: { "Cache-Control": "no-store" } });
    }

    const result = await getTurso().execute({
      sql: `SELECT account_number_last4, ifsc, bank_name, branch_name, city, state,
                   account_holder_name, status, updated_at
            FROM merchant_bank_accounts WHERE uid = ? LIMIT 1`,
      args: [identity.uid]
    });
    const row = result.rows[0];
    if (!row) return NextResponse.json({ account: null }, { headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({
      account: {
        accountNumberMasked: String(row.account_number_last4),
        ifsc: String(row.ifsc),
        bankName: String(row.bank_name),
        branchName: String(row.branch_name || ""),
        city: String(row.city || ""),
        state: String(row.state || ""),
        accountHolderName: String(row.account_holder_name),
        status: String(row.status) as "verified",
        updatedAt: String(row.updated_at)
      }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const identity = await verifyFirebaseBearer(request);
    const body = await request.json() as BankDetailsInput;
    const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.trim() : "";
    const confirmAccountNumber = typeof body.confirmAccountNumber === "string" ? body.confirmAccountNumber.trim() : "";
    const ifsc = typeof body.ifsc === "string" ? body.ifsc.trim().toUpperCase() : "";
    const accountHolderName = typeof body.accountHolderName === "string" ? body.accountHolderName.trim() : "";

    if (!/^\d{9,18}$/.test(accountNumber)) throw new Error("Account number must contain 9–18 digits.");
    if (accountNumber !== confirmAccountNumber) throw new Error("Account numbers do not match.");
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw new Error("Enter a valid 11-character IFSC code.");
    if (accountHolderName.length < 2 || accountHolderName.length > 120) {
      throw new Error("Account holder name is required and must contain 2–120 characters.");
    }

    const branch = await lookupIFSC(ifsc);
    if (!branch) throw new Error("IFSC code was not found. Check the code and try again.");
    if (!branch.bankName || !branch.branchName) throw new Error("The IFSC lookup did not return complete bank and branch details.");

    const encrypted = encryptAccountNumber(accountNumber);
    const now = new Date().toISOString();
    await getTurso().execute({
      sql: `INSERT INTO merchant_bank_accounts (
              uid, account_number_encrypted, account_number_last4,
              ifsc, bank_name, branch_name, city, state,
              account_holder_name, status, validation_scope, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', 'account_format_and_ifsc', ?, ?)
            ON CONFLICT(uid) DO UPDATE SET
              account_number_encrypted = excluded.account_number_encrypted,
              account_number_last4 = excluded.account_number_last4,
              ifsc = excluded.ifsc,
              bank_name = excluded.bank_name,
              branch_name = excluded.branch_name,
              city = excluded.city,
              state = excluded.state,
              account_holder_name = excluded.account_holder_name,
              status = 'verified',
              validation_scope = 'account_format_and_ifsc',
              updated_at = excluded.updated_at`,
      args: [
        identity.uid, encrypted, accountNumber.slice(-4), ifsc,
        branch.bankName, branch.branchName, branch.city, branch.state,
        accountHolderName, now, now
      ]
    });

    return NextResponse.json({
      ok: true,
      message: "Bank details saved. IFSC and account-number format checks passed.",
      account: {
        accountNumberMasked: accountNumber.slice(-4),
        ifsc,
        bankName: branch.bankName,
        branchName: branch.branchName,
        city: branch.city,
        state: branch.state,
        accountHolderName,
        status: "verified",
        updatedAt: now
      }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
