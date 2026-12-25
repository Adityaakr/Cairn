# Uploading a file without a filename crashes when names are kept

With `UPLOAD_KEEP_FILENAME` or `UPLOAD_KEEP_EXTENSIONS` on, the code reads attributes that are only set when the upload has a filename, and raises an `AttributeError`.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_file.py
```

It ends with:

```text
"UPLOAD_DELETE_TMP": False,
                "MAX_MEMORY_FILE_SIZE": 10,
            },
        )
>       file.write(b"123456789012")

tests/test_file.py:68:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
python_multipart/multipart.py:591: in write
    return self.on_data(data)
           ^^^^^^^^^^^^^^^^^^
python_multipart/multipart.py:617: in on_data
    self.flush_to_disk()
python_multipart/multipart.py:508: in flush_to_disk
    new_file = self._get_disk_file()
               ^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = File(file_name=None, field_name=None)

    def _get_disk_file(self) -> BufferedRandom:
        """This function is responsible for getting a file object on-disk for us."""
        self.logger.info("Opening a file on disk")

        file_dir = self._config.get("UPLOAD_DIR")
        keep_filename = self._config.get("UPLOAD_KEEP_FILENAME", False)
        keep_extensions = self._config.get("UPLOAD_KEEP_EXTENSIONS", False)
        delete_tmp = self._config.get("UPLOAD_DELETE_TMP", True)
        tmp_file: None | BufferedRandom = None

        # If we have a directory and are to keep the filename...
        if file_dir is not None and keep_filename:
            self.logger.info("Saving with filename in: %r", file_dir)

            # Build our filename.
            # TODO: what happens if we don't have a filename?
>           fname = self._file_base + self._ext if keep_extensions else self._file_base
                    ^^^^^^^^^^^^^^^
E           AttributeError: 'File' object has no attribute '_file_base'. Did you mean: '_file_name'?

python_multipart/multipart.py:542: AttributeError
=========================== short test summary info ============================
FAILED tests/test_file.py::test_keep_extensions_without_filename - AttributeError: 'File' object has no attribute '_ext'
FAILED tests/test_file.py::test_keep_filename_without_filename - AttributeError: 'File' object has no attribute '_file_base'. Did you mean: '_file_name'?
========================= 2 failed, 2 passed in 0.13s ==========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
