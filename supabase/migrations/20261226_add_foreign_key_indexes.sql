-- Indexes on foreign keys and the status/date filter used by the Orders tab (already applied to the aleyas-oven project).
create index if not exists invoice_items_ingredient_id_idx on public.invoice_items (ingredient_id);
create index if not exists recipe_ingredients_ingredient_id_idx on public.recipe_ingredients (ingredient_id);
create index if not exists products_recipe_id_idx on public.products (recipe_id);
create index if not exists reservation_items_product_id_idx on public.reservation_items (product_id);
create index if not exists reservations_status_due_date_idx on public.reservations (status, due_date);
