import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { it, expect, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { FileActions } from "./BillsPage";
function show(demo = false) {
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: () => "blob:sample",
      revokeObjectURL: vi.fn(),
    }),
  );
  render(
    <MemoryRouter>
      <FileActions
        bill={{
          number: "AF-000001",
          date: "2026-12-29",
          mobile: "9000000000",
          buyer: "Sample buyer",
          orderId: "o1",
          orderNumber: "ORD-A",
          demo,
          total: 5000,
          pdf: btoa("%PDF-1.4"),
        }}
      />
    </MemoryRouter>,
  );
}
it("passes the saved PDF file to the device share sheet only after a click", async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal(
    "navigator",
    Object.create(navigator, {
      share: { value: share },
      canShare: { value: () => true },
    }),
  );
  show();
  expect(share).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: /Share PDF/ }));
  const file = share.mock.calls[0][0].files[0];
  expect(file.name).toBe("AF-000001.pdf");
  expect(file.type).toBe("application/pdf");
  expect(file.size).toBe(8);
});
it("provides a PDF and correct Indian chat link when sharing files is unsupported", () => {
  show();
  expect(screen.getByText("Download PDF").closest("a")).toHaveAttribute(
    "download",
    "AF-000001.pdf",
  );
  expect(
    screen.getByText("Open customer WhatsApp").closest("a"),
  ).toHaveAttribute("href", "https://wa.me/919000000000");
});
it("never directs a test invoice to a sample phone number", () => {
  show(true);
  expect(screen.queryByText("Open customer WhatsApp")).toBeNull();
});
