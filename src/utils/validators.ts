/** Reusable Mongoose validators. */

export const wholeNumber = {
  validator: (v: unknown) => v === undefined || v === null || Number.isInteger(v),
  message: "{PATH} must be a whole number",
};

export const httpUrl = {
  validator: (v: unknown) => {
    if (v === undefined || v === null || v === "") return true;
    if (typeof v !== "string" || !URL.canParse(v)) return false;
    const { protocol } = new URL(v);
    return protocol === "https:" || protocol === "http:";
  },
  message: "{PATH} must be a valid http(s) URL",
};

/** Bangladeshi mobile: 01XXXXXXXXX, optionally prefixed with +88 / 88. */
export const BD_PHONE_REGEX = /^(?:\+?88)?01[3-9]\d{8}$/;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
