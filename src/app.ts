import express from "express";

const app = express();

app.get("/", (req, res) => {
  res.json({
    message: "Hello PaylinkyLink API is running"!,
  });
});

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    message: "API is healthy and running",
  });
});

export default app;
