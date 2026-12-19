import { Router } from "express";
import {
  registerApplication
} from "../controllers/application.controller";

const router = Router();

router.post("/register", registerApplication);

export default router;