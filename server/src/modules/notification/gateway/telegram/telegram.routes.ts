import { Router } from "express";
import { telegramController } from "./telegram.controller";

const router = Router();
router.post("/webhook", telegramController.handleWebhook);
export default router;
