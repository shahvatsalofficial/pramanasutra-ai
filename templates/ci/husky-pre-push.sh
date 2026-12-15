#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Copyright (c) Vatsal Shah
# Husky: save as .husky/pre-push. A fast static scan before each push. It never runs your tests.
npx --yes pramanasutra@0.8.0 scan --path . --changed --no-report --quiet
c=$?
# Exit 3 means no evidence file was given, which is expected in a hook. Stop the push on 1 (error) or 2 (NO_GO) only.
[ $c -eq 0 ] || [ $c -eq 3 ]
