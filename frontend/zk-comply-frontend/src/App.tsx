import { useState } from "react";
import { ComplianceForm } from "./components/ComplianceForm";

function App() {
  const [apiKey, setApiKey] = useState(
    () => sessionStorage.getItem("acbu_api_key") || ""
  );

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="flex items-center justify-between h-14 px-4 max-w-2xl mx-auto">
          <div>
            <h1 className="text-sm font-semibold leading-none">ZK-Comply</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Zero-knowledge compliance for ACBU
            </p>
          </div>
          {!apiKey && (
            <div className="flex items-center gap-2">
              <input
                type="password"
                placeholder="ACBU API key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="h-8 w-48 rounded-md border border-input bg-transparent px-2.5 py-1 text-xs shadow-xs focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
              />
            </div>
          )}
        </div>
      </header>

      <main className="px-4 py-6 pb-24 max-w-2xl mx-auto space-y-6">
        {!apiKey ? (
          <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="size-12 rounded-full bg-secondary flex items-center justify-center">
                <svg
                  className="size-6 text-muted-foreground"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="font-semibold">Enter your ACBU API Key</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Your API key is stored in session storage when you sign in to
                  ACBU. Find it in your ACBU dashboard under Settings → API
                  Keys.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <ComplianceForm apiKey={apiKey} />
        )}
      </main>
    </div>
  );
}

export default App;
