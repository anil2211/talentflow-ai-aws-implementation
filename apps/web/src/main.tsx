import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

class ApplicationErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("Unhandled frontend rendering error", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="grid min-h-screen place-items-center bg-[#f7f8fc] px-5 py-12">
          <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm" role="alert">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-rose-50 text-xl font-bold text-rose-600">!</div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">Something went wrong</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              TalentFlow could not display this page. Your saved information has not been intentionally changed.
              Reload the page to try again.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-100"
            >
              Reload application
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Required application root element was not found.");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ApplicationErrorBoundary>
      <App />
    </ApplicationErrorBoundary>
  </React.StrictMode>
);
