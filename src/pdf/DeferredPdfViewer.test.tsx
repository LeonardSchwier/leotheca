import { fireEvent, render } from "@testing-library/preact";
import { expect, it, vi } from "vitest";
import { DeferredPdfViewer } from "./DeferredPdfViewer";

const loadViewer = vi.hoisted(() =>
  vi
    .fn()
    .mockRejectedValueOnce(new Error("private chunk path"))
    .mockResolvedValue({
      PdfViewer: ({ path }: { path: string }) => <p>{path}</p>,
    }),
);
vi.mock("./PdfViewer", () => loadViewer());

it("loads only on mount, retries a failed import and uses the latest path", async () => {
  expect(loadViewer).not.toHaveBeenCalled();
  const view = render(<DeferredPdfViewer path="first.pdf" />);
  expect(view.getByRole("status").textContent).toContain("Loading PDF");
  expect((await view.findByRole("alert")).textContent).toBe(
    "Couldn’t load the PDF viewer.Retry",
  );
  fireEvent.click(view.getByRole("button", { name: "Retry" }));
  view.rerender(<DeferredPdfViewer path="second.pdf" />);
  await view.findByText("second.pdf");
  view.rerender(<DeferredPdfViewer path="third.pdf" />);
  expect(view.getByText("third.pdf")).toBeTruthy();
  expect(loadViewer).toHaveBeenCalledTimes(2);
  view.unmount();
});
