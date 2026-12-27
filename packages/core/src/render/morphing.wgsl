fn resolve(instance: u32) -> Mark {
  let origin = from_mark(element(instance, series.origin), part(instance, series.origin), series.origin);
  return morph(origin, mark(element(instance, series.to), part(instance, series.to), series.to), series.morph);
}
