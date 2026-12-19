import { Router } from "express";

import {
  initiatePayment
} from "../controllers/payment.controller";

import {
  paymentCallback
} from "../controllers/callback.controller";

const router = Router();

router.post("/initiate", initiatePayment);

router.post("/callback", paymentCallback);

export default router;