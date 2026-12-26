/** Validates and replaces req.params / req.query / req.body. ZodErrors reach errorHandler (400). */
export const validate = (schemas) => (req, _res, next) => {
  try {
    if (schemas.params)
      // Merge: a schema that only describes :id must not drop other route parameters such as :n.
      req.params = { ...req.params, ...schemas.params.parse(req.params) };
    if (schemas.query)
      req.query = schemas.query.parse(req.query);
    if (schemas.body)
      req.body = schemas.body.parse(req.body);
    next();
  } catch (err) {
    next(err);
  }
};
