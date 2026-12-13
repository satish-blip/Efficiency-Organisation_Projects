FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /workspace

# Install uv for fast package installs + Jupyter Notebook 7 / Lab 4 + starter DS stack
RUN pip install --no-cache-dir uv && \
    uv pip install --system \
      "notebook>=7.0" \
      "jupyterlab>=4.0" \
      pandas numpy plotly openpyxl

# Optional Step 3 visual low-code tools (uncomment to enable):
# RUN uv pip install --system buckaroo pygwalker

COPY . /opt/jupyter-buckets
RUN uv pip install --system --no-deps /opt/jupyter-buckets && \
    jupyter server extension enable --sys-prefix jupyter_buckets

EXPOSE 8888

CMD ["jupyter", "notebook", "--ip=0.0.0.0", "--port=8888", "--no-browser", "--allow-root", "--ServerApp.root_dir=/workspace/notebooks"]
