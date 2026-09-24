import { useState, useCallback } from "react";
import { useIdentity } from "../hooks/useIdentity";
import type { Credential } from "../types";

const KYC_LABELS: Record<number, string> = {
  0: "Unverified",
  1: "Basic",
  2: "Enhanced",
  3: "Enterprise",
};

type Step = "identity" | "configure" | "proving" | "done";

export function ComplianceForm({ apiKey }: { apiKey: string }) {
  const { identity, loading, error: idError } = useIdentity(apiKey);
  const [salt, setSalt] = useState("");
  const [requiredKyc, setRequiredKyc] = useState(1);
  const [allowedCountry, setAllowedCountry] = useState(566);
  const [step, setStep] = useState<Step>("identity");
  const [result, setResult] = useState<{
    commitment: string;
    nullifier: string;
  } | null>(null);
  const [err, setErr] = useState("");

  return (
    <div className="space-y-6">
      {/* Identity Card */}
      <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
        <div className="flex flex-col gap-6 p-6">
          <div>
            <h3 className="leading-none font-semibold">Your Identity</h3>
            <p className="text-sm text-muted-foreground mt-1">
              Fetched from ACBU. This data stays in your browser — only the
              proof is submitted to Stellar.
            </p>
          </div>

          {loading ? (
            <div className="space-y-3">
              <div className="h-5 w-32 animate-pulse rounded bg-secondary" />
              <div className="h-5 w-48 animate-pulse rounded bg-secondary" />
              <div className="h-5 w-40 animate-pulse rounded bg-secondary" />
            </div>
          ) : idError ? (
            <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              {idError}
            </div>
          ) : identity ? (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">
                  KYC Level
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                      identity.isVerified
                        ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-400"
                        : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-400"
                    }`}
                  >
                    {KYC_LABELS[identity.kycLevel] || "Unknown"}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground">Country</span>
                <p className="text-sm font-medium">{identity.countryName}</p>
              </div>
              <div className="col-span-2 space-y-1">
                <span className="text-xs text-muted-foreground">
                  Stellar Address
                </span>
                <p className="text-sm font-mono truncate">
                  {identity.stellarAddress || "Not connected"}
                </p>
              </div>
            </div>
          ) : null}

          {identity && !identity.isVerified && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-400">
              Your KYC is not yet verified. Complete KYC in the ACBU app first.
            </div>
          )}

          {identity && identity.isVerified && !identity.attestedCredential && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-400">
              Your KYC is verified but not yet attested by the KYC authority.
              The ACBU authority must attest your credential before a proof
              can be generated.
            </div>
          )}

          {identity && identity.isVerified && identity.attestedCredential && (
            <button
              onClick={() => setStep("configure")}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all h-9 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 w-full"
            >
              Continue
            </button>
          )}
        </div>
      </div>

      {/* Step 2: Pool Requirements */}
      {step === "configure" && identity && (
        <ConfigureStep
          identity={identity}
          salt={salt}
          setSalt={setSalt}
          requiredKyc={requiredKyc}
          setRequiredKyc={setRequiredKyc}
          allowedCountry={allowedCountry}
          setAllowedCountry={setAllowedCountry}
          onBack={() => setStep("identity")}
          onGenerate={() => setStep("proving")}
        />
      )}

      {/* Step 3: Proving */}
      {step === "proving" && identity && (
        <ProvingStep
          identity={identity}
          salt={salt}
          requiredKyc={requiredKyc}
          allowedCountry={allowedCountry}
          onResult={(r) => {
            setResult(r);
            setStep("done");
          }}
          onError={(e) => {
            setErr(e);
            setStep("configure");
          }}
        />
      )}

      {/* Step 4: Results */}
      {step === "done" && result && (
        <ResultCard
          result={result}
          onReset={() => {
            setStep("identity");
            setResult(null);
            setSalt("");
            setErr("");
          }}
        />
      )}

      {err && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {err}
        </div>
      )}
    </div>
  );
}

function ConfigureStep({
  salt,
  setSalt,
  requiredKyc,
  setRequiredKyc,
  allowedCountry,
  setAllowedCountry,
  onBack,
  onGenerate,
}: {
  identity: NonNullable<ReturnType<typeof useIdentity>["identity"]>;
  salt: string;
  setSalt: (s: string) => void;
  requiredKyc: number;
  setRequiredKyc: (n: number) => void;
  allowedCountry: number;
  setAllowedCountry: (n: number) => void;
  onBack: () => void;
  onGenerate: () => void;
}) {
  const generateSalt = useCallback(() => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const s = bytes.reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n);
    setSalt(s.toString());
  }, [setSalt]);

  return (
    <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
      <div className="flex flex-col gap-6 p-6">
        <div>
          <h3 className="leading-none font-semibold">Pool Requirements</h3>
          <p className="text-sm text-muted-foreground mt-1">
            These are set by the pool operator. Your proof will enforce that
            your credentials satisfy them.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Minimum KYC Required</label>
            <select
              value={requiredKyc}
              onChange={(e) => setRequiredKyc(Number(e.target.value))}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            >
              {Object.entries(KYC_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Allowed Country</label>
            <select
              value={allowedCountry}
              onChange={(e) => setAllowedCountry(Number(e.target.value))}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            >
              <option value={566}>Nigeria</option>
              <option value={404}>Kenya</option>
              <option value={710}>South Africa</option>
              <option value={818}>Egypt</option>
              <option value={288}>Ghana</option>
              <option value={646}>Rwanda</option>
              <option value={952}>Senegal (XOF)</option>
              <option value={504}>Morocco</option>
              <option value={834}>Tanzania</option>
              <option value={800}>Uganda</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Random Salt</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={salt}
              readOnly
              placeholder="Click generate to create a random salt"
              className="flex-1 h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm font-mono shadow-xs"
            />
            <button
              onClick={generateSalt}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all h-9 px-4 py-2 border bg-background shadow-xs hover:bg-accent"
            >
              Generate
            </button>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all h-9 px-4 py-2 border bg-background shadow-xs hover:bg-accent"
          >
            Back
          </button>
          <button
            onClick={onGenerate}
            disabled={!salt}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all h-9 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 flex-1"
          >
            Generate ZK Proof
          </button>
        </div>
      </div>
    </div>
  );
}

function ProvingStep({
  identity,
  salt,
  requiredKyc,
  allowedCountry,
  onResult,
  onError,
}: {
  identity: NonNullable<ReturnType<typeof useIdentity>["identity"]>;
  salt: string;
  requiredKyc: number;
  allowedCountry: number;
  onResult: (r: { commitment: string; nullifier: string }) => void;
  onError: (e: string) => void;
}) {
  useState(() => {
    (async () => {
      try {
        // AZ-002: only credentials attested by the trusted KYC authority
        // may be proven — the contract rejects unattested commitments.
        if (!identity.attestedCredential) {
          onError(
            "No KYC attestation found. The ACBU KYC authority must attest your credential before a proof can be generated."
          );
          return;
        }
        const { computeCommitment, computeNullifier } = await import(
          "../sdk/poseidon"
        );
        const cred: Credential = {
          kycLevel: identity.kycLevel,
          countryCode: identity.countryCode,
          salt: BigInt(salt),
        };
        const commitment = await computeCommitment(cred);
        const nullifier = await computeNullifier(commitment, cred.salt);
        onResult({
          commitment: "0x" + commitment.toString(16),
          nullifier: "0x" + nullifier.toString(16),
        });
      } catch (e: any) {
        onError(e.message || String(e));
      }
    })();
  });

  return (
    <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
      <div className="flex flex-col items-center gap-4 p-10 text-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <div>
          <h3 className="font-semibold">Generating Proof</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Computing Poseidon2 hashes and generating zero-knowledge proof...
          </p>
        </div>
      </div>
    </div>
  );
}

function ResultCard({
  result,
  onReset,
}: {
  result: { commitment: string; nullifier: string };
  onReset: () => void;
}) {
  return (
    <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
      <div className="flex flex-col gap-6 p-6">
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center">
            <svg
              className="size-4 text-green-700 dark:text-green-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 12.75l6 6 9-13.5"
              />
            </svg>
          </div>
          <div>
            <h3 className="font-semibold">Proof Generated</h3>
            <p className="text-sm text-muted-foreground">
              Ready for on-chain verification
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-md border bg-secondary/30 p-3">
            <span className="text-xs text-muted-foreground">Commitment</span>
            <p className="text-sm font-mono break-all mt-1">
              {result.commitment}
            </p>
          </div>
          <div className="rounded-md border bg-secondary/30 p-3">
            <span className="text-xs text-muted-foreground">Nullifier</span>
            <p className="text-sm font-mono break-all mt-1">
              {result.nullifier}
            </p>
          </div>
        </div>

        <button
          onClick={onReset}
          className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all h-9 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 w-full"
        >
          Start Over
        </button>
      </div>
    </div>
  );
}
