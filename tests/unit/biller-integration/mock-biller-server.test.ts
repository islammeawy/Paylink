import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { ElectroCoAdapter } from "../../../src/modules/biller-integration/adapters/electroco.adapter";
import { AquaCoAdapter } from "../../../src/modules/biller-integration/adapters/aquaco.adapter";
import { TopUpNetAdapter } from "../../../src/modules/biller-integration/adapters/topupnet.adapter";
import { BillerUnavailableError } from "../../../src/modules/biller-integration/adapters/http-biller-adapter";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createMockBillerServer } = require("../../../mock-billers/server.cjs") as {
  createMockBillerServer: (options: {
    mode: string;
    signingSecret?: string;
    delayMs?: number;
  }) => Server;
};

async function startServer(mode: string, signingSecret?: string): Promise<{ server: Server; baseUrl: string }> {
  const server = createMockBillerServer({ mode, signingSecret, delayMs: 25 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

describe("Mock biller servers end-to-end with adapters", () => {
  const servers: Server[] = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))),
    );
  });

  it("handles ElectroCo v2 signed payment and status query against mock server", async () => {
    const secret = "mock-secret-v2";
    const { server, baseUrl } = await startServer("ELECTROCO", secret);
    servers.push(server);

    const adapter = new ElectroCoAdapter({
      baseUrl,
      apiVersion: "V2",
      signingSecret: secret,
    });

    const outcome = await adapter.pay({
      billerCode: "ELECTROCO",
      paymentReference: "PAY-123456",
      billReference: "1234567890",
      amount: "350.00",
    });
    expect(outcome).toEqual({
      status: "CONFIRMED",
      billerReference: "ELEC-V2-123456",
    });

    const status = await adapter.queryStatus("ELECTROCO", "PAY-123456");
    expect(status).toEqual({
      status: "CONFIRMED",
      billerReference: "ELEC-V2-123456",
    });
  });

  it("simulates AquaCo refusal and outage mode on mock server", async () => {
    const { server, baseUrl } = await startServer("AQUACO");
    servers.push(server);

    const adapter = new AquaCoAdapter({ baseUrl });
    const refused = await adapter.pay({
      billerCode: "AQUACO",
      paymentReference: "PAY-AQ-1",
      billReference: "REFUSE-99",
      amount: "100.00",
    });
    expect(refused).toEqual({
      status: "REFUSED",
      reasonCode: "AQUA_OVER_BILL",
      message: "Amount exceeds bill",
    });

    await fetch(`${baseUrl}/admin/simulation`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ simulation: "OUTAGE" }),
    });

    await expect(
      adapter.pay({
        billerCode: "AQUACO",
        paymentReference: "PAY-AQ-2",
        billReference: "12345678",
        amount: "100.00",
      }),
    ).rejects.toBeInstanceOf(BillerUnavailableError);
  });

  it("supports TopUpNet ACCEPTED and status polling against mock server", async () => {
    const { server, baseUrl } = await startServer("TOPUPNET");
    servers.push(server);

    const adapter = new TopUpNetAdapter({ baseUrl });
    const payOutcome = await adapter.pay({
      billerCode: "TOPUPNET",
      paymentReference: "PAY-TU-999",
      billReference: "01012345678",
      amount: "50.00",
    });
    expect(payOutcome.status).toBe("UNKNOWN");

    const statusOutcome = await adapter.queryStatus("TOPUPNET", "PAY-TU-999");
    expect(statusOutcome).toEqual({
      status: "CONFIRMED",
      billerReference: "TOP-TU-999",
    });
  });
});
