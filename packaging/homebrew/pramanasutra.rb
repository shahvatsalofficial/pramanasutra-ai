# sha256 measured 2026-12-16 from
# https://registry.npmjs.org/pramanasutra/-/pramanasutra-0.8.1.tgz
# This formula is not in a tap. brew install was not run.
class Pramanasutra < Formula
  desc "Evidence-first QA and release review CLI"
  homepage "https://shahvatsalofficial.github.io/pramanasutra-ai/"
  url "https://registry.npmjs.org/pramanasutra/-/pramanasutra-0.8.1.tgz"
  sha256 "e980f8eeb5dea97ae2afd7dbbf90432cd745563a4aa04481c33665c903cc426e"
  license "Apache-2.0"
  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
  end

  test do
    assert_match "0.8.1", shell_output("#{bin}/pramanasutra version")
  end
end
