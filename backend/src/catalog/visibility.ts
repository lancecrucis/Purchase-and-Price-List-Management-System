export function productCostColumn(canViewCosts: boolean) {
  return canViewCosts ? ', cc.numerical_value::text AS numerical_value' : ''
}
