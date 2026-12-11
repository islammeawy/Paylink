import { ValidationError } from "../../../shared/errors";

export interface InputFieldSchema {
  field: string;
  type: string;
  pattern?: string;
  required: boolean;
  label?: string;
}

export interface InputValidationError {
  field: string;
  message: string;
}

export interface InputValidationOutcome {
  valid: boolean;
  errors: InputValidationError[];
}

export function requireNonEmptyText(
  value: string,
  fieldLabel: string,
  errorCode = "INVALID_BILLER_DATA",
): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError(`${fieldLabel} cannot be empty`, errorCode, {
      field: fieldLabel,
    });
  }
  return value.trim();
}

export class InputSchemaValidator {
  static normalizeAndValidateSchemas(
    schemas: InputFieldSchema[],
  ): InputFieldSchema[] {
    if (!Array.isArray(schemas)) {
      throw new ValidationError(
        "inputFields must be an array",
        "INVALID_INPUT_SCHEMA",
      );
    }

    return schemas.map((item) => {
      if (!item) {
        throw new ValidationError(
          "Input field schema entry cannot be null or undefined",
          "INVALID_INPUT_SCHEMA",
        );
      }

      const field = requireNonEmptyText(
        item.field,
        "Input field name",
        "INVALID_INPUT_SCHEMA",
      );
      const type = requireNonEmptyText(
        item.type,
        `Input field "${field}" type`,
        "INVALID_INPUT_SCHEMA",
      );

      if (item.pattern !== undefined) {
        try {
          new RegExp(item.pattern);
        } catch {
          throw new ValidationError(
            `Invalid regex pattern for field "${field}"`,
            "INVALID_INPUT_SCHEMA",
          );
        }
      }

      return {
        field,
        type,
        ...(item.pattern !== undefined ? { pattern: item.pattern } : {}),
        required: Boolean(item.required),
        ...(item.label !== undefined ? { label: item.label.trim() } : {}),
      };
    });
  }

  static validateInputs(
    schemas: readonly InputFieldSchema[],
    inputs: unknown,
  ): InputValidationError[] {
    if (inputs === null || typeof inputs !== "object" || Array.isArray(inputs)) {
      return [{ field: "inputs", message: "Inputs must be a key-value object" }];
    }

    const inputMap = inputs as Record<string, unknown>;
    const errors: InputValidationError[] = [];

    for (const schema of schemas) {
      const error = InputSchemaValidator.validateField(schema, inputMap[schema.field]);
      if (error) {
        errors.push(error);
      }
    }

    return errors;
  }

  private static validateField(
    schema: InputFieldSchema,
    rawValue: unknown,
  ): InputValidationError | null {
    const label = schema.label ?? schema.field;
    const isMissing =
      rawValue === undefined ||
      rawValue === null ||
      (typeof rawValue === "string" && rawValue.trim().length === 0);

    if (isMissing) {
      return schema.required
        ? { field: schema.field, message: `${label} is required` }
        : null;
    }

    const typeError = InputSchemaValidator.checkValueType(schema, rawValue, label);
    if (typeError) {
      return typeError;
    }

    if (schema.pattern && typeof rawValue === "string") {
      const regex = new RegExp(schema.pattern);
      if (!regex.test(rawValue.trim())) {
        return {
          field: schema.field,
          message: `${label} does not match required format`,
        };
      }
    }

    return null;
  }

  private static checkValueType(
    schema: InputFieldSchema,
    rawValue: unknown,
    label: string,
  ): InputValidationError | null {
    if (schema.type === "number") {
      const isFiniteNumber =
        typeof rawValue === "number" && Number.isFinite(rawValue);
      const isFiniteNumericString =
        typeof rawValue === "string" &&
        rawValue.trim().length > 0 &&
        Number.isFinite(Number(rawValue.trim()));
      if (!isFiniteNumber && !isFiniteNumericString) {
        return {
          field: schema.field,
          message: `${label} must be a finite number`,
        };
      }
      return null;
    }

    if (schema.type === "boolean") {
      if (typeof rawValue !== "boolean") {
        return { field: schema.field, message: `${label} must be a boolean` };
      }
      return null;
    }

    if (typeof rawValue !== "string") {
      return { field: schema.field, message: `${label} must be a string` };
    }

    return null;
  }
}
