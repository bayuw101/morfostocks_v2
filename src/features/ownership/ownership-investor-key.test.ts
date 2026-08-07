import { describe, expect, it } from "vitest";

import {
  buildOwnershipHolderKey,
  buildOwnershipInvestorDisplayName,
  buildOwnershipInvestorNameKey,
} from "@/features/ownership/ownership-investor-key";

describe("ownership investor key", () => {
  it("normalizes reordered holder names into the same duplication-prevention key", () => {
    expect(buildOwnershipInvestorNameKey("LO KHENG HONG. DRS")).toBe(
      buildOwnershipInvestorNameKey("DRS LO KHENG HONG"),
    );
    expect(buildOwnershipHolderKey("AADI", "LO KHENG HONG. DRS")).toBe(
      buildOwnershipHolderKey("aadi", "DRS LO KHENG HONG"),
    );
  });

  it("drops punctuation and numbers while keeping a stable lexical token order", () => {
    expect(buildOwnershipInvestorNameKey("PT. ABC 123, TBK")).toBe("ABC PT TBK");
  });

  it("ignores legal-form wrappers when enough meaningful tokens remain", () => {
    expect(
      buildOwnershipInvestorNameKey(
        "PERUSAHAAN PERSEROAN (PERSERO) PT DANANTARA ASSET MANAGEMENT",
      ),
    ).toBe(buildOwnershipInvestorNameKey("PT DANANTARA ASSET MANAGEMENT (PERSERO)"));
    expect(
      buildOwnershipHolderKey(
        "AADI",
        "PERUSAHAAN PERSEROAN (PERSERO) PT DANANTARA ASSET MANAGEMENT",
      ),
    ).toBe(buildOwnershipHolderKey("AADI", "PT DANANTARA ASSET MANAGEMENT (PERSERO)"));
  });

  it("keeps the fuller token set when removing wrappers would leave only one token", () => {
    expect(buildOwnershipInvestorNameKey("PT PANINVEST TBK")).toBe("PANINVEST PT TBK");
  });

  it("creates a cleaner canonical display name for equivalent investor aliases", () => {
    expect(
      buildOwnershipInvestorDisplayName(
        "PERUSAHAAN PERSEROAN (PERSERO) PT DANANTARA ASSET MANAGEMENT",
      ),
    ).toBe("DANANTARA ASSET MANAGEMENT");
    expect(buildOwnershipInvestorDisplayName("PT DANANTARA ASSET MANAGEMENT (PERSERO)")).toBe(
      "DANANTARA ASSET MANAGEMENT",
    );
    expect(buildOwnershipInvestorDisplayName("LO KHENG HONG. DRS")).toBe("LO KHENG HONG");
    expect(buildOwnershipInvestorDisplayName("DRS LO KHENG HONG")).toBe("LO KHENG HONG");
  });

  it("maps known IDX holder aliases to stable canonical keys", () => {
    expect(buildOwnershipInvestorNameKey("TELEKOMUNIKASI INDONESIA")).toBe(
      buildOwnershipInvestorNameKey("TELKOM INDONESIA"),
    );
    expect(buildOwnershipInvestorNameKey("PT TASPEN PERSERO")).toBe(
      buildOwnershipInvestorNameKey("TASPEN"),
    );
    expect(buildOwnershipInvestorNameKey("NIVEN HOLDINGS LIMITED")).toBe(
      buildOwnershipInvestorNameKey("NIVEN HOLDING LIMITED"),
    );
    expect(buildOwnershipInvestorNameKey("UBS AG HONG KONG")).toBe(
      buildOwnershipInvestorNameKey("UBS AG HONGKONG"),
    );
    expect(buildOwnershipInvestorNameKey("SINTAWATY KUSTADY")).toBe(
      buildOwnershipInvestorNameKey("SINTAWATI KUSTADY"),
    );
  });
});
