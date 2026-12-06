export function productCostColumn(canViewCosts: boolean) {
  return canViewCosts ? ', cc.code AS unit_cost_code, cc.numerical_value::text AS numerical_value' : ''
}
