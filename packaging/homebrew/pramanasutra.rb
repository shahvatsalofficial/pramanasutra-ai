# This formula is not in a tap. Do not brew-install it until the 0.5.0
# tarball exists on npm and a real digest is added. No digest is invented here.
class Pramanasutra < Formula
  desc "Evidence-first QA and release review CLI"
  homepage "https://shahvatsalofficial.github.io/pramanasutra-ai/"
  url "https://registry.npmjs.org/pramanasutra/-/pramanasutra-0.5.0.tgz"
  version "0.5.0"
  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
  end

  test do
    assert_match "0.5.0", shell_output("#{bin}/pramanasutra version")
  end
end
