const http = require("node:http");

const mode = (process.env.BILLER_MODE || "ELECTROCO").toUpperCase();
const port = Number(process.env.PORT || 4001);

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/health") {
    send(response, 200, { status: "OK", biller: mode });
    return;
  }

  if (mode === "ELECTROCO") {
    if (request.method === "GET" && url.pathname === "/bills/inquire") {
      send(response, 200, {
        billReference: url.searchParams.get("meterNumber"),
        billAmount: "350.00",
        status: "DUE",
      });
      return;
    }
    if (request.method === "POST" && url.pathname === "/payments/pay") {
      const body = await readJson(request);
      send(response, 200, {
        status: "CONFIRMED",
        billerReference: `ELEC-${String(body.ref || "UNKNOWN").slice(-6)}`,
      });
      return;
    }
  }

  if (mode === "AQUACO") {
    if (request.method === "POST" && url.pathname === "/soap/inquiry") {
      response.writeHead(200, { "content-type": "application/xml" });
      response.end("<Inquiry><DueAmount>350.00</DueAmount><Status>DUE</Status></Inquiry>");
      return;
    }
    if (request.method === "POST" && url.pathname === "/soap/payment") {
      let body = "";
      request.on("data", (chunk) => {
        body += chunk;
      });
      request.on("end", () => {
        const refused = body.includes("AccountNumber>REFUSE");
        response.writeHead(refused ? 400 : 200, { "content-type": "application/xml" });
        response.end(
          refused
            ? "<Payment><ErrorCode>AQUA_OVER_BILL</ErrorCode><Message>Amount exceeds bill</Message></Payment>"
            : "<Payment><Status>CONFIRMED</Status><BillerReference>AQUA-1001</BillerReference></Payment>",
        );
      });
      return;
    }
  }

  if (mode === "TOPUPNET") {
    if (request.method === "GET" && url.pathname === "/topups/inquire") {
      send(response, 200, { billAmount: "100.00", status: "DUE" });
      return;
    }
    if (request.method === "POST" && url.pathname === "/topups/pay") {
      const body = await readJson(request);
      send(response, 202, {
        status: "ACCEPTED",
        paymentReference: body.paymentReference,
        message: "Top-up accepted",
      });
      return;
    }
  }

  send(response, 404, { code: "NOT_FOUND", message: "Mock biller route not found" });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`${mode} mock biller listening on port ${port}`);
});
