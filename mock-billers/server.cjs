const http = require("node:http");
const { createHmac, timingSafeEqual } = require("node:crypto");

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function sendJson(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function sendXml(response, status, xml) {
  response.writeHead(status, { "content-type": "application/xml" });
  response.end(xml);
}

function verifyHmac(secret, payload, provided) {
  if (!secret) {
    return true;
  }
  if (!provided || typeof provided !== "string") {
    return false;
  }
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createMockBillerServer(options = {}) {
  const mode = (options.mode || process.env.BILLER_MODE || "ELECTROCO").toUpperCase();
  const signingSecret =
    options.signingSecret ?? process.env.ELECTROCO_SIGNING_SECRET ?? "";
  let simulation = (
    options.simulation ||
    process.env.BILLER_SIMULATION_MODE ||
    "NORMAL"
  ).toUpperCase();
  let delayMs = Number(options.delayMs ?? process.env.BILLER_DELAY_MS ?? 11_500);

  return http.createServer(async (request, response) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);

    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { status: "OK", biller: mode, simulation });
      return;
    }

    if (request.method === "POST" && url.pathname === "/admin/simulation") {
      const raw = await readBody(request);
      const parsed = raw ? JSON.parse(raw) : {};
      if (typeof parsed.simulation === "string") {
        simulation = parsed.simulation.toUpperCase();
      }
      if (typeof parsed.delayMs === "number" && parsed.delayMs >= 0) {
        delayMs = parsed.delayMs;
      }
      sendJson(response, 200, { biller: mode, simulation, delayMs });
      return;
    }

    const rawBody = await readBody(request);
    const upperBody = rawBody.toUpperCase();
    const upperQuery = url.search.toUpperCase();

    if (simulation === "OUTAGE" || upperBody.includes("OUTAGE") || upperQuery.includes("OUTAGE")) {
      sendJson(response, 503, { code: "BILLER_OUTAGE", message: `${mode} is temporarily unavailable` });
      return;
    }

    if (simulation === "DELAY" || upperBody.includes("DELAY") || upperQuery.includes("DELAY")) {
      await sleep(delayMs);
    }

    if (mode === "ELECTROCO") {
      if (request.method === "GET" && url.pathname === "/bills/inquire") {
        sendJson(response, 200, {
          billReference: url.searchParams.get("meterNumber"),
          billAmount: "350.00",
          status: "DUE",
        });
        return;
      }
      if (request.method === "POST" && url.pathname === "/payments/pay") {
        const body = rawBody ? JSON.parse(rawBody) : {};
        if (simulation === "FAIL" || String(body.meter || "").toUpperCase().includes("REFUSE")) {
          sendJson(response, 400, {
            status: "FAILED",
            code: "ELEC_REFUSED",
            message: "ElectroCo refused payment",
          });
          return;
        }
        sendJson(response, 200, {
          status: "CONFIRMED",
          billerReference: `ELEC-${String(body.ref || "UNKNOWN").slice(-6)}`,
        });
        return;
      }
      if (request.method === "GET" && url.pathname === "/payments/status") {
        const ref = url.searchParams.get("ref") || "UNKNOWN";
        sendJson(response, 200, {
          status: simulation === "FAIL" ? "FAILED" : "CONFIRMED",
          billerReference: `ELEC-${ref.slice(-6)}`,
        });
        return;
      }
      if (request.method === "POST" && url.pathname === "/v2/inquiries") {
        const body = rawBody ? JSON.parse(rawBody) : {};
        sendJson(response, 200, {
          meterId: body.meterId,
          billAmount: "350.00",
          status: "DUE",
        });
        return;
      }
      if (request.method === "POST" && url.pathname === "/v2/payments") {
        const sig = request.headers["x-paylink-signature"];
        if (!verifyHmac(signingSecret, rawBody, sig)) {
          sendJson(response, 401, {
            status: "FAILED",
            code: "INVALID_SIGNATURE",
            message: "Invalid ElectroCo v2 signature",
          });
          return;
        }
        const body = rawBody ? JSON.parse(rawBody) : {};
        if (
          simulation === "FAIL" ||
          String(body.meterId || "").toUpperCase().includes("REFUSE") ||
          !body.amountPiasters
        ) {
          sendJson(response, 400, {
            status: "FAILED",
            code: "ELEC_V2_REFUSED",
            message: "ElectroCo v2 refused payment",
          });
          return;
        }
        sendJson(response, 200, {
          status: "CONFIRMED",
          billerReference: `ELEC-V2-${String(body.paymentId || "UNKNOWN").slice(-6)}`,
        });
        return;
      }
      if (request.method === "GET" && url.pathname === "/v2/payments/status") {
        const paymentId = url.searchParams.get("paymentId") || "";
        const sig = request.headers["x-paylink-signature"];
        if (!verifyHmac(signingSecret, paymentId, sig)) {
          sendJson(response, 401, {
            status: "FAILED",
            code: "INVALID_SIGNATURE",
            message: "Invalid ElectroCo v2 signature",
          });
          return;
        }
        sendJson(response, 200, {
          status: simulation === "FAIL" ? "FAILED" : "CONFIRMED",
          billerReference: `ELEC-V2-${paymentId.slice(-6)}`,
        });
        return;
      }
    }

    if (mode === "AQUACO") {
      if (request.method === "POST" && url.pathname === "/soap/inquiry") {
        sendXml(response, 200, "<Inquiry><DueAmount>350.00</DueAmount><Status>DUE</Status></Inquiry>");
        return;
      }
      if (request.method === "POST" && url.pathname === "/soap/payment") {
        const refused =
          simulation === "FAIL" ||
          upperBody.includes("ACCOUNTNUMBER>REFUSE") ||
          upperBody.includes("ACCOUNTNUMBER>FAIL");
        sendXml(
          response,
          refused ? 400 : 200,
          refused
            ? "<Payment><ErrorCode>AQUA_OVER_BILL</ErrorCode><Message>Amount exceeds bill</Message></Payment>"
            : `<Payment><Status>CONFIRMED</Status><BillerReference>AQUA-${Date.now()}</BillerReference></Payment>`,
        );
        return;
      }
      if (request.method === "POST" && url.pathname === "/soap/status") {
        const refused = simulation === "FAIL" || upperBody.includes("REFUSE");
        sendXml(
          response,
          200,
          refused
            ? "<Status><Status>FAILED</Status><ErrorCode>AQUA_REFUSED</ErrorCode><Message>Payment failed</Message></Status>"
            : "<Status><Status>CONFIRMED</Status><BillerReference>AQUA-1001</BillerReference></Status>",
        );
        return;
      }
    }

    if (mode === "TOPUPNET") {
      if (request.method === "GET" && url.pathname === "/topups/inquire") {
        sendJson(response, 200, { billAmount: "100.00", status: "DUE" });
        return;
      }
      if (request.method === "POST" && url.pathname === "/topups/pay") {
        const body = rawBody ? JSON.parse(rawBody) : {};
        if (simulation === "FAIL" || String(body.phoneNumber || "").toUpperCase().includes("REFUSE")) {
          sendJson(response, 400, {
            status: "FAILED",
            code: "TOPUP_INVALID_PHONE",
            message: "TopUpNet refused phone number",
          });
          return;
        }
        sendJson(response, 202, {
          status: "ACCEPTED",
          paymentReference: body.paymentReference,
          message: "Top-up accepted",
        });
        return;
      }
      if (request.method === "GET" && url.pathname.startsWith("/topups/status/")) {
        const ref = decodeURIComponent(url.pathname.slice("/topups/status/".length));
        if (simulation === "FAIL") {
          sendJson(response, 200, {
            status: "FAILED",
            code: "TOPUP_FAILED",
            message: "TopUpNet failed",
          });
          return;
        }
        sendJson(response, 200, {
          status: "CONFIRMED",
          billerReference: `TOP-${ref.slice(-6)}`,
        });
        return;
      }
    }

    sendJson(response, 404, { code: "NOT_FOUND", message: "Mock biller route not found" });
  });
}

if (require.main === module) {
  const mode = (process.env.BILLER_MODE || "ELECTROCO").toUpperCase();
  const port = Number(process.env.PORT || 4001);
  const server = createMockBillerServer({ mode });
  server.listen(port, "0.0.0.0", () => {
    console.log(`${mode} mock biller listening on port ${port}`);
  });
}

module.exports = { createMockBillerServer };
