import { Router, type IRouter } from "express";
import healthRouter from "./health";
import productsRouter from "./products";
import ordersRouter from "./orders";
import adminRouter from "./admin";
import paymentsRouter from "./payments";
import pushRouter from "./push";
import analyticsRouter from "./analytics";
import storageRouter from "./storage";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/products", productsRouter);
router.use("/orders", ordersRouter);
router.use("/admin", adminRouter);
router.use("/payments", paymentsRouter);
router.use("/push", pushRouter);
router.use("/analytics", analyticsRouter);
router.use(storageRouter);

export default router;
