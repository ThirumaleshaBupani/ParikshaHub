import type {
  Request,
  Response,
  NextFunction
} from "express";

export function allocationAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {

  const adminKey = process.env.ALLOCATION_ADMIN_KEY;

  const providedKey = req.header("x-admin-key");

  if (!adminKey) {
    res.status(503).json({
      success: false,
      message: "Allocation authorization not configured",
      requestId: res.locals.requestId
    });

    return;
  }

  if (!providedKey || providedKey !== adminKey) {
    res.status(401).json({
      success: false,
      message: "Unauthorized access",
      requestId: res.locals.requestId
    });

    return;
  }

  next();
}