# Not an image to build. It holds the scanner versions for scripts/scan.sh in a form that
# Dependabot can update.
FROM zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f AS gitleaks
FROM semgrep/semgrep:1.190.0-nonroot@sha256:450e7629f8bf35e13a25f1a0824c8cfebdebd08e7325823d8ac2cc8be189de45 AS semgrep
FROM aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 AS trivy
