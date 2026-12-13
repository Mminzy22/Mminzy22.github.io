# frozen_string_literal: true

require "minitest/autorun"

class ContrastTest < Minitest::Test
  ROOT = File.expand_path("../..", __dir__)
  PAIRS = [%w[text bg], %w[text surface], %w[text-muted bg], %w[text-muted surface],
           %w[text-muted chip], %w[accent bg], %w[accent surface], %w[accent accent-tint]].freeze

  # 알림 상자(prompt-tip/info/warning/danger): 본문 글자, 아이콘, 본문 링크가 각 배경 위에서 4.5:1 이상
  PROMPT_PAIRS = %w[tip info warning danger].flat_map do |k|
    [["text", "prompt-#{k}-bg"], ["prompt-#{k}-icon-color", "prompt-#{k}-bg"], ["accent", "prompt-#{k}-bg"]]
  end.freeze

  def token(mode, name)
    src = File.read(File.join(ROOT, "_sass/themes/_#{mode}.scss"))
    m = src.match(/^\s*--#{Regexp.escape(name)}:\s*(#[0-9a-fA-F]{6})\s*;/)
    m && m[1].downcase
  end

  def lum(hex)
    hex.delete("#").scan(/../).map do |h|
      c = h.hex / 255.0
      c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055)**2.4
    end.then { |r, g, b| 0.2126 * r + 0.7152 * g + 0.0722 * b }
  end

  def ratio(a, b)
    hi, lo = [lum(a), lum(b)].sort.reverse
    (hi + 0.05) / (lo + 0.05)
  end

  def assert_pairs(mode)
    (PAIRS + PROMPT_PAIRS).each do |fg, bg|
      f = token(mode, fg)
      b = token(mode, bg)
      assert f && b, "#{mode}: --#{fg} or --#{bg} missing"
      r = ratio(f, b)
      assert_operator r, :>=, 4.5, "#{mode}: #{fg} #{f} on #{bg} #{b} = #{r.round(2)}"
    end
  end

  def test_light_pairs_meet_aa = assert_pairs(:light)
  def test_dark_pairs_meet_aa = assert_pairs(:dark)

  def test_light_values_match_spec
    assert_equal "#2f6b55", token(:light, "accent")
    assert_equal "#f6f6f6", token(:light, "bg")
  end

  def test_dark_values_match_spec
    assert_equal "#7cc2a4", token(:dark, "accent")
    assert_equal "#141516", token(:dark, "bg")
  end
end
