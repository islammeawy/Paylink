import { Injectable } from "@nestjs/common";

@Injectable()
export class AppService {
  getRoot() {
    return { message: "Hello Paylink API is running" };
  }

  getHealth() {
    return {
      status: "OK",
      message: "API is healthy and running",
    };
  }
}
