-- Remove only the exact product inserted by the old signup seed.
DELETE FROM public."Producto"
WHERE sku = 'PRO-001'
  AND nombre = 'Tarima de madera'
  AND unidad_medida = 'Pieza'
  AND norte = 120
  AND centro = 0
  AND sur = 0
  AND activo = true;
