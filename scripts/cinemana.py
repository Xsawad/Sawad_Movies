#!/usr/bin/env python3
"""تشغيل خدمة سينمانا الموحّدة على المنفذ 5055 للاستخدام مع الموقع."""
import os
import sys

IQ_DIR = "/home/gold/iq"
sys.path.insert(0, IQ_DIR)
os.chdir(IQ_DIR)

from cinemana_api import app  # noqa: E402

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5055, debug=False, threaded=True)
