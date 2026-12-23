"""중개소 분석 계산 점검: python magazine/scripts/test_brokers.py"""
from make_brokers import fee_rent, fee_sale, grades

near = lambda a, b: abs(a - b) < 1
assert near(fee_sale(4e7), 24e4) and near(fee_sale(4.9e7), 25e4)         # 한도 25만 원
assert near(fee_sale(1.9e8), 80e4) and near(fee_sale(2e8), 80e4)         # 구간이 바뀌어도 금액은 이어진다
assert near(fee_sale(9e8), 45e5) and near(fee_sale(15e8), 105e5)
assert near(fee_sale(3e8, True), 15e5)                                   # 오피스텔 0.5%
assert near(fee_rent(3e8, 0), 90e4) and near(fee_rent(9e7, 0), 30e4)
assert near(fee_rent(1e7, 5e5), (1e7 + 5e5 * 100) * .004)                # 6천만 원: ×100 그대로
assert near(fee_rent(1e7, 3e5), (1e7 + 3e5 * 70) * .005)                 # 4천만 원: ×70 으로 다시 계산
g = grades({c: i for i, c in enumerate("abcdefghij")})
assert g["a"] == (1, 5) and g["j"] == (10, 1) and [v[1] for v in g.values()] == [5, 5, 4, 4, 3, 3, 2, 2, 1, 1]
print("중개소 분석 계산 점검 통과")
