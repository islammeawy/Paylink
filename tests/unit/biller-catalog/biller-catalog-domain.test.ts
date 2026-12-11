import { ServiceUnavailableError, ValidationError } from "../../../src/shared/errors";
import { Biller } from "../../../src/modules/biller-catalog/domain/biller.entity";
import {
  BillerServiceEntity,
  type InputFieldSchema,
} from "../../../src/modules/biller-catalog/domain/biller-service.entity";

const electricitySchema: InputFieldSchema[] = [
  {
    field: "meter_number",
    type: "regex",
    pattern: "^[0-9]{10}$",
    required: true,
    label: "Meter Number",
  },
];

const mobileSchema: InputFieldSchema[] = [
  {
    field: "phone_number",
    type: "regex",
    pattern: "^01[0125][0-9]{8}$",
    required: true,
    label: "Mobile Number",
  },
  {
    field: "customer_note",
    type: "string",
    required: false,
    label: "Optional Note",
  },
];

function createActiveBiller(overrides?: Partial<{ id: string; code: string; name: string; protocol: string; isActive: boolean }>): Biller {
  return Biller.create({
    id: overrides?.id ?? "biller-elec-1",
    code: overrides?.code ?? "ELECTROCO",
    name: overrides?.name ?? "ElectroCo",
    protocol: overrides?.protocol ?? "REST_JSON",
    isActive: overrides?.isActive ?? true,
  });
}

function createActiveService(
  overrides?: Partial<{
    id: string;
    billerId: string;
    serviceCode: string;
    name: string;
    category: "ELECTRICITY" | "WATER" | "MOBILE_TOPUP" | "INTERNET";
    minAmount: string;
    maxAmount: string;
    inputFields: InputFieldSchema[];
    isActive: boolean;
  }>,
): BillerServiceEntity {
  return BillerServiceEntity.create({
    id: overrides?.id ?? "svc-elec-1",
    billerId: overrides?.billerId ?? "biller-elec-1",
    serviceCode: overrides?.serviceCode ?? "ELECTRICITY",
    name: overrides?.name ?? "Electricity Bill Payment",
    category: overrides?.category ?? "ELECTRICITY",
    minAmount: overrides?.minAmount ?? "5.00",
    maxAmount: overrides?.maxAmount ?? "10000.00",
    inputFields: overrides?.inputFields ?? electricitySchema,
    isActive: overrides?.isActive ?? true,
  });
}

describe("Biller Catalog Domain Rules (RED -> GREEN -> REFACTOR)", () => {
  describe("Availability checks (active vs. disabled)", () => {
    it("throws ServiceUnavailableError (503) when the biller is disabled", () => {
      const disabledBiller = createActiveBiller({ isActive: false });
      const activeService = createActiveService();

      expect(() => activeService.ensureAvailable(disabledBiller)).toThrow(
        ServiceUnavailableError,
      );

      try {
        activeService.ensureAvailable(disabledBiller);
      } catch (error) {
        expect(error).toBeInstanceOf(ServiceUnavailableError);
        expect((error as ServiceUnavailableError).statusCode).toBe(503);
      }
    });

    it("throws ServiceUnavailableError (503) when the service is disabled", () => {
      const activeBiller = createActiveBiller({ isActive: true });
      const disabledService = createActiveService({ isActive: false });

      expect(() => disabledService.ensureAvailable(activeBiller)).toThrow(
        ServiceUnavailableError,
      );

      try {
        disabledService.validateRequest(activeBiller, {
          meter_number: "1234567890",
        });
      } catch (error) {
        expect(error).toBeInstanceOf(ServiceUnavailableError);
        expect((error as ServiceUnavailableError).statusCode).toBe(503);
      }
    });

    it("allows toggling biller and service active status via domain methods", () => {
      const biller = createActiveBiller({ isActive: true });
      const service = createActiveService({ isActive: true });

      biller.disable();
      expect(biller.isActive).toBe(false);
      expect(() => service.ensureAvailable(biller)).toThrow(ServiceUnavailableError);

      biller.activate();
      expect(biller.isActive).toBe(true);
      expect(() => service.ensureAvailable(biller)).not.toThrow();

      service.disable();
      expect(service.isActive).toBe(false);
      expect(() => service.ensureAvailable(biller)).toThrow(ServiceUnavailableError);

      service.activate();
      expect(service.isActive).toBe(true);
      expect(() => service.ensureAvailable(biller)).not.toThrow();
    });
  });

  describe("Service configuration bounds validation", () => {
    it("rejects negative or zero minAmount bounds", () => {
      expect(() => createActiveService({ minAmount: "-5.00" })).toThrow(ValidationError);
      expect(() => createActiveService({ minAmount: "0.00" })).toThrow(ValidationError);
    });

    it("rejects minAmount greater than maxAmount", () => {
      expect(() =>
        createActiveService({ minAmount: "500.00", maxAmount: "100.00" }),
      ).toThrow(ValidationError);
    });

    it("rejects invalid regex patterns in input field schemas", () => {
      expect(() =>
        createActiveService({
          inputFields: [
            {
              field: "meter_number",
              type: "regex",
              pattern: "[invalid(",
              required: true,
            },
          ],
        }),
      ).toThrow(ValidationError);
    });

    it("rejects empty biller code, name, or protocol", () => {
      expect(() => createActiveBiller({ code: "  " })).toThrow(ValidationError);
      expect(() => createActiveBiller({ name: "" })).toThrow(ValidationError);
      expect(() => createActiveBiller({ protocol: "" })).toThrow(ValidationError);
    });
  });

  describe("Payment amount bounds validation", () => {
    it("accepts inclusive minAmount and maxAmount boundary values", () => {
      const service = createActiveService({ minAmount: "10.00", maxAmount: "5000.00" });

      expect(() => service.validateAmount("10.00")).not.toThrow();
      expect(() => service.validateAmount("250.50")).not.toThrow();
      expect(() => service.validateAmount("5000.00")).not.toThrow();
    });

    it("rejects amounts below minAmount or above maxAmount", () => {
      const service = createActiveService({ minAmount: "10.00", maxAmount: "5000.00" });

      expect(() => service.validateAmount("9.99")).toThrow(ValidationError);
      expect(() => service.validateAmount("5000.01")).toThrow(ValidationError);
    });
  });

  describe("Required input field and regex validation", () => {
    it("fails when a required field is missing or blank", () => {
      const biller = createActiveBiller();
      const service = createActiveService();

      const missingResult = service.validateRequest(biller, {});
      expect(missingResult.valid).toBe(false);
      expect(missingResult.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: "meter_number" }),
        ]),
      );

      const blankResult = service.validateRequest(biller, { meter_number: "   " });
      expect(blankResult.valid).toBe(false);
      expect(blankResult.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: "meter_number" }),
        ]),
      );
    });

    it("fails when input value has the wrong runtime type", () => {
      const biller = createActiveBiller();
      const service = createActiveService();

      const wrongTypeResult = service.validateRequest(biller, {
        meter_number: 1234567890 as unknown as string,
      });

      expect(wrongTypeResult.valid).toBe(false);
      expect(wrongTypeResult.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: "meter_number" }),
        ]),
      );
    });

    it("fails when meter number or Egyptian mobile number fails regex pattern", () => {
      const biller = createActiveBiller();
      const elecService = createActiveService();
      const topUpService = createActiveService({
        id: "svc-topup-1",
        serviceCode: "MOBILE_PREPAID",
        category: "MOBILE_TOPUP",
        inputFields: mobileSchema,
      });

      const badMeter = elecService.validateRequest(biller, { meter_number: "12345" });
      expect(badMeter.valid).toBe(false);
      expect(badMeter.errors?.[0].field).toBe("meter_number");

      const badPhone = topUpService.validateRequest(biller, {
        phone_number: "02012345678",
      });
      expect(badPhone.valid).toBe(false);
      expect(badPhone.errors?.[0].field).toBe("phone_number");
    });

    it("reports amount bound error inside validateRequest when amount is outside service range", () => {
      const biller = createActiveBiller();
      const service = createActiveService({ minAmount: "10.00", maxAmount: "500.00" });

      const result = service.validateRequest(
        biller,
        { meter_number: "1234567890" },
        "600.00",
      );

      expect(result.valid).toBe(false);
      expect(result.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: "amount" })]),
      );
    });

    it("passes cleanly for valid inquiry and payment inputs (including optional fields omitted)", () => {
      const biller = createActiveBiller();
      const elecService = createActiveService();
      const topUpService = createActiveService({
        id: "svc-topup-1",
        serviceCode: "MOBILE_PREPAID",
        category: "MOBILE_TOPUP",
        minAmount: "5.00",
        maxAmount: "10000.00",
        inputFields: mobileSchema,
      });

      const elecValid = elecService.validateRequest(
        biller,
        { meter_number: "1234567890" },
        "350.00",
      );
      expect(elecValid).toEqual({ valid: true, errors: [] });

      const mobileValid = topUpService.validateRequest(
        biller,
        { phone_number: "01012345678" },
        "50.00",
      );
      expect(mobileValid).toEqual({ valid: true, errors: [] });
    });

    it("rejects NaN, Infinity, and -Infinity in numeric input fields and amount validation", () => {
      const biller = createActiveBiller();
      const numericFieldService = createActiveService({
        inputFields: [{ field: "units", type: "number", required: true }],
      });

      const nonFiniteInputs: unknown[] = [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        "NaN",
        "Infinity",
        "-Infinity",
      ];

      for (const badValue of nonFiniteInputs) {
        const result = numericFieldService.validateRequest(biller, {
          units: badValue,
        });
        expect(result.valid).toBe(false);
        expect(result.errors).toEqual(
          expect.arrayContaining([expect.objectContaining({ field: "units" })]),
        );

        try {
          numericFieldService.validateAmount(badValue as string | number);
          throw new Error("Expected ValidationError");
        } catch (error) {
          expect(error).toBeInstanceOf(ValidationError);
          expect((error as ValidationError).statusCode).toBe(422);
        }
      }
    });
  });
});
