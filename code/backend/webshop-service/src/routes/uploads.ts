/**
 * Upload routes for the webshop-service (products/api-specification.md, Webshop).
 *
 * @module routes/uploads
 */
import express, { Router, type RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { FileTooLargeError, NotFoundError, ValidationError } from '../lib/errors.js';
import { UPLOADS_DIR, uploadService } from '../services/index.js';
import { MAX_UPLOAD_BYTES } from '../services/UploadService.js';

/** Reads the one file of the form into memory, so nothing is saved before it is checked. */
const readFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 },
}).single('file');

/** Runs {@link readFile} and turns its errors into the errors of the API: they are all about what the client sent. */
const receiveFile: RequestHandler = (req, res, next) => {
  readFile(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return next(new FileTooLargeError(`This file is too large. The maximum is ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`));
    }
    next(new ValidationError('The upload is not valid. Send one image in the field "file".'));
  });
};

/** Router mounted at `/uploads`. */
export const uploadsRouter = Router();

/**
 * `POST /uploads` - saves a photo or logo from the field `file` of a `multipart/form-data` form.
 * Responds `201` with its `asset_url`, `400 VALIDATION_FAILED` when it is not a PNG or JPG, or
 * `413 FILE_TOO_LARGE` above 5 MB.
 *
 * @example
 * // Response 201
 * { "asset_url": "/api/webshop/uploads/2f1c….png" }
 */
uploadsRouter.post('/', receiveFile, async (req, res, next) => {
  try {
    if (!req.file) throw new ValidationError('Send an image in the field "file".');
    res.status(201).json({ asset_url: await uploadService.saveImage(req.file.buffer) });
  } catch (err) {
    next(err);
  }
});

/** `GET /uploads/:name` - an uploaded image. A name is never used again, so browsers can keep it. */
uploadsRouter.use(
  express.static(UPLOADS_DIR, {
    index: false,
    redirect: false,
    immutable: true,
    maxAge: '1y',
    // The browser must show it as the image it is, and never guess another type
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  }),
);

uploadsRouter.use((_req, _res, next) => next(new NotFoundError('This upload does not exist.')));
